import type { Physics } from "phaser";
import type Enemy from "@entities/Enemy/Enemy";
import { ENEMY_HIT_MINION } from "@entities/Minion/events";
import { BANE_DEFS, type BaneRequest } from "@entities/UI/baneDefs";
import type { OnHitAbilityDef, SignatureAbilityDef, SignatureEffect } from "@/types/game";
import type { GameSceneLike } from "@/types/scene";
import { isAIFrozen } from "@/lab/freeze";
import { PLAYER_STRUCK } from "@entities/Player/events";
import { onHitBaneRequest } from "../onHit";
import type { AbilityHandle } from "../types";
import {
    connectsOf,
    launchShot,
    lineClear,
    PROJECTILE_REACH,
    runDistance,
    segmentDistance,
} from "./connect";
import { claimTelegraph, releaseTelegraph } from "./coordinator";
import { TelegraphView } from "./telegraph";
import { effectiveWindup } from "./tuning";
import { anyZoneContains, reachOf, zonesFor, type Point, type Zone } from "./zones";

// A telegraphed signature move (#1170, combat epic #1167). Off cooldown with
// its target in reach, the enemy holds still while a red zone fills over the
// windup; then everything inside the zone takes the hit, except a player in
// their dash's dodge window. A stun, freeze or knockback during the windup
// cancels the move and starts its cooldown. Driven by the scene's update
// event, so it pauses with the scene; windups and cooldowns are timed on that
// event's clock (the game loop's own time), not on summed frame deltas, which
// Phaser smooths and so fall behind on slow frames.

const CHARGE_MS = 220;
// How far behind its target a blinking enemy lands, in px.
const BLINK_BEHIND = 40;
// How close to a charge's run a target's centre must be to be touched, in px
// past half the line's drawn width: a player who keeps out of the red line is
// never touched.
const CONTACT_REACH = 8;
// A cooldown drawn for an enemy's first move, as a share of the range: enemies
// spawned together do not all fire on sight.
const FIRST_COOLDOWN_SHARE = 0.5;

export type MovePhase = "ready" | "windup" | "charging" | "cooldown";

/** What the Combat lab and the telegraph overlay read off a move. */
export interface SignatureHandle extends AbilityHandle {
    readonly kind: "signature";
    readonly def: SignatureAbilityDef;
    phase(): MovePhase;
    /** True while the enemy must hold still (windup or charge). */
    busy(): boolean;
    /** Cancels a windup in progress (knockback); no-op otherwise. */
    interrupt(): void;
    /** Starts the move now, skipping cooldown and reach. False if it can't. */
    trigger(): boolean;
    /** Puts the move off cooldown. */
    makeReady(): void;
    /** Seconds until ready; 0 when ready. */
    cooldownLeft(): number;
    /** The windup in progress: its zones, fill (0..1) and length (s); else null. */
    telegraph(): { zones: Zone[]; fill: number; windup: number } | null;
}

type Hittable = Point & { alive?: boolean };

interface Dodger {
    dash?: { isDodging?: () => boolean };
}

const isDodging = (player: unknown): boolean =>
    (player as Dodger | null)?.dash?.isDodging?.() === true;

function drawCooldown([min, max]: [number, number], share = 1): number {
    return (min + Math.random() * (max - min)) * share * 1000;
}

/**
 * The player-side bane of a move that lands. A stun or root is applied by the
 * handle itself (it ends it on the loop clock).
 */
function applyBane(scene: GameSceneLike, effect: SignatureEffect): void {
    const banes = scene.player?.banes;
    if (!banes || effect.kind === "stun" || effect.kind === "root") return;
    if (!("magnitude" in effect) && !(effect.kind in BANE_DEFS)) return;
    const bane = effect as Extract<SignatureEffect, { magnitude?: number }>;
    const onHit: OnHitAbilityDef = {
        kind: "onHit",
        bane: bane.kind,
        chance: 1,
        ...(bane.seconds !== undefined && { durationMs: bane.seconds * 1000 }),
        ...(bane.magnitude !== undefined && { magnitude: bane.magnitude }),
    };
    const request: BaneRequest = onHitBaneRequest(onHit);
    banes.apply(request);
}

export function attachSignature(enemy: Enemy, def: SignatureAbilityDef): SignatureHandle {
    // Captured now: the enemy's `scene` can be gone by cleanup time.
    const scene = enemy.scene as GameSceneLike;
    const species = enemy.key;
    let phase: MovePhase = "cooldown";
    // The game loop time of the latest update; windups and cooldowns read it.
    let now = 0;
    let readyAt: number | null = null;
    let firstCooldownMs: number | null = drawCooldown(def.cooldown, FIRST_COOLDOWN_SHARE);
    let windupStart = 0;
    let windupMs = 0;
    let zones: Zone[] = [];
    let view: TelegraphView | null = null;
    let released = false;
    let interrupted = false;
    let chargeTween: { remove(): void } | null = null;
    let chargeEnd: Point | null = null;
    // A stun or root this move put on the player, ended at `until` on the loop
    // clock (the effect's own timer runs on the smoothed scene clock and is
    // kept only as a backstop). The handle is its control source.
    let control: { kind: "stun" | "root"; until: number } | null = null;

    const endControl = (): void => {
        if (!control) return;
        scene.player?.banes?.releaseControl(control.kind, handleSource);
        control = null;
    };

    const target = (): Hittable | null => {
        const t = (enemy.foe ?? enemy.target) as Hittable | null;
        return t && typeof t.x === "number" && t.alive !== false ? t : null;
    };

    const endWindup = (): void => {
        view?.destroy();
        view = null;
        zones = [];
        releaseTelegraph(scene, handle);
    };

    const drawReadyAt = (): void => {
        readyAt = now + drawCooldown(def.cooldown);
    };

    const startCooldown = (): void => {
        phase = "cooldown";
        if (readyAt === null || readyAt <= now) drawReadyAt();
    };

    const elapsedMs = (): number => now - windupStart;

    // At most 2 telegraphs at once per pack (#1175); an enemy in no pack
    // shares the cap with others on the same target.
    const capKey = (aim: Hittable): unknown => enemy.pack ?? aim;

    const begin = (aim: Hittable): void => {
        phase = "windup";
        interrupted = false;
        windupStart = now;
        windupMs = effectiveWindup(def.windup, species) * 1000;
        if (def.blink) blinkBehind(aim);
        zones = zonesFor(def, enemy, aim);
        enemy.body?.setVelocity(0, 0);
        enemy.body?.setAcceleration(0, 0);
        view = new TelegraphView(scene, zones);
    };

    // Lands on the far side of the target from where the enemy stood.
    const blinkBehind = (aim: Point): void => {
        const away = Math.atan2(aim.y - enemy.y, aim.x - enemy.x);
        enemy.setPosition(
            aim.x + Math.cos(away) * BLINK_BEHIND,
            aim.y + Math.sin(away) * BLINK_BEHIND
        );
        enemy.body?.updateFromGameObject();
    };

    const power = (): number => Math.round((enemy.stats.damage ?? 0) * def.damage);

    // The move lands on the player: damage, then its effect.
    const hitPlayer = (): void => {
        const player = scene.player;
        if (!player?.alive || isDodging(player)) return;
        scene.events.emit("enemy:attack", power(), "melee", enemy);
        scene.events.emit(PLAYER_STRUCK, enemy);
        const effect = def.effect;
        if (effect?.kind === "stun" || effect?.kind === "root") {
            endControl();
            player.banes.applyControl(effect.kind, handleSource, effect.seconds * 1000);
            control = { kind: effect.kind, until: now + effect.seconds * 1000 };
        } else if (effect) applyBane(scene, effect);
    };

    const hitMinion = (minion: { hit(power: number, by: Enemy): void }): void => {
        minion.hit(power(), enemy);
        scene.events.emit(ENEMY_HIT_MINION, power(), "melee", enemy, minion);
    };

    // Player minions (#731) near the move, alive.
    const minionsNear = (reach: number) =>
        (scene.allies?.within(enemy, reach) ?? []).filter((minion) => minion.alive);

    const zoneReach = (...only: Zone[]): number =>
        Math.max(...(only.length ? only : zones).map((z) => z.size + z.width));

    // Hits everyone inside the zone, as long as `reaches` lets the move get
    // to them (a weapon's line of sight; nothing for an area or a lob).
    const strikeZone = (reaches: (p: Point) => boolean): void => {
        const player = scene.player;
        if (player?.alive && anyZoneContains(zones, player) && reaches(player)) hitPlayer();
        minionsNear(zoneReach() * 2).forEach((minion) => {
            if (anyZoneContains(zones, minion) && reaches(minion)) hitMinion(minion);
        });
    };

    // Fires one projectile down each line zone (a fan has several), or at the
    // centre of any other zone; it hits the first target it meets.
    const fire = (): void => {
        for (const zone of zones) {
            const to =
                zone.shape === "line"
                    ? {
                          x: zone.origin.x + Math.cos(zone.angle) * zone.size,
                          y: zone.origin.y + Math.sin(zone.angle) * zone.size,
                      }
                    : zone.origin;
            const from = { x: enemy.x, y: enemy.y };
            launchShot(scene, {
                kind: "projectile",
                owner: enemy,
                from,
                to,
                meet: (a, b) => {
                    const player = scene.player;
                    if (player?.alive && !isDodging(player)) {
                        if (segmentDistance(player, a, b) <= PROJECTILE_REACH) {
                            hitPlayer();
                            return true;
                        }
                    }
                    const minion = minionsNear(zoneReach() * 2).find(
                        (m) => segmentDistance(m, a, b) <= PROJECTILE_REACH
                    );
                    if (minion) hitMinion(minion);
                    return !!minion;
                },
            });
        }
    };

    // Throws over whatever stands between, to the centre of its first zone;
    // where it lands it hits everyone inside the zones it drew.
    const lob = (): void => {
        const landed = zones;
        const centre = landed[0]?.origin;
        if (!centre) return;
        launchShot(scene, {
            kind: "lob",
            owner: enemy,
            from: { x: enemy.x, y: enemy.y },
            to: centre,
            land: () => {
                if (released) return;
                const player = scene.player;
                if (player?.alive && anyZoneContains(landed, player)) hitPlayer();
                const reach = Math.max(...landed.map((z) => z.size + z.width)) * 2;
                (scene.allies?.within(centre, reach) ?? []).forEach((minion) => {
                    if (minion.alive && anyZoneContains(landed, minion)) hitMinion(minion);
                });
            },
        });
    };

    const strike = (): void => {
        switch (connectsOf(def)) {
            case "area":
                return strikeZone(() => true);
            case "weapon":
                return strikeZone((p) => lineClear(scene, enemy, p));
            case "projectile":
                return fire();
            case "lob":
                return lob();
            case "body":
                // A body move hits by contact while it charges (charge()).
                return;
        }
    };

    const charge = (zone: Zone): void => {
        const want = {
            x: zone.origin.x + Math.cos(zone.angle) * zone.size,
            y: zone.origin.y + Math.sin(zone.angle) * zone.size,
        };
        // Walls and trees stop the charge where they start.
        const body = enemy.body as Physics.Arcade.Body | undefined;
        let fraction = 1;
        if (scene.navigation && body) {
            body.updateFromGameObject();
            const rect = {
                x: body.x - enemy.x,
                y: body.y - enemy.y,
                width: body.width,
                height: body.height,
            };
            fraction = Math.max(0, Math.min(1, scene.navigation.firstHit(enemy, want, rect)));
        }
        const end = {
            x: enemy.x + (want.x - enemy.x) * fraction,
            y: enemy.y + (want.y - enemy.y) * fraction,
        };
        phase = "charging";
        chargeEnd = end;
        // A body move hits whoever stands on the run it will make: the line
        // from here to where the charge stops, so an obstacle short of the
        // target saves them. Decided as the run starts, as the zone fills.
        if (connectsOf(def) === "body") {
            const reach = zone.width / 2 + CONTACT_REACH;
            const from = { x: enemy.x, y: enemy.y };
            const player = scene.player;
            if (player?.alive && runDistance(player, from, end) <= reach) hitPlayer();
            minionsNear(zoneReach(zone) * 2).forEach((minion) => {
                if (runDistance(minion, from, end) <= reach) hitMinion(minion);
            });
        }
        chargeTween = scene.tweens.add({
            targets: enemy,
            x: end.x,
            y: end.y,
            duration: CHARGE_MS * fraction || 1,
            onComplete: () => {
                chargeTween = null;
                chargeEnd = null;
                if (!released) startCooldown();
            },
        });
    };

    // Ends a charge at once, at its end point (a Combat lab trigger mid-run).
    const finishCharge = (): void => {
        chargeTween?.remove();
        chargeTween = null;
        if (chargeEnd) {
            enemy.setPosition(chargeEnd.x, chargeEnd.y);
            enemy.body?.updateFromGameObject();
        }
        chargeEnd = null;
        startCooldown();
    };

    const update = (time: number): void => {
        now = time;
        if (control && now >= control.until) endControl();
        if (firstCooldownMs !== null) {
            readyAt = now + firstCooldownMs;
            firstCooldownMs = null;
        }
        if (released || !enemy.alive || enemy.state !== "spawned") return;
        if (phase === "cooldown" && readyAt !== null && now >= readyAt) phase = "ready";
        if (phase === "ready") {
            const aim = target();
            // Freeze AI (Combat lab) holds natural moves; trigger() still works.
            if (!aim || isAIFrozen() || enemy.isStunned() || enemy.isDisplaced?.()) return;
            if (enemy.distanceToTarget() > reachOf(def, enemy.attack_radius ?? 0)) return;
            if (!claimTelegraph(scene, capKey(aim), handle)) return;
            begin(aim);
            return;
        }
        if (phase !== "windup") return;
        if (interrupted || enemy.isStunned() || enemy.isDisplaced?.()) {
            endWindup();
            drawReadyAt();
            startCooldown();
            return;
        }
        view?.draw(Math.min(1, elapsedMs() / windupMs));
        if (elapsedMs() < windupMs) return;
        const line = zones[0];
        strike();
        // The cooldown starts at the hit, also for a charge still running.
        drawReadyAt();
        endWindup();
        if (def.charge && line) charge(line);
        else startCooldown();
    };

    const handleSource = { id: `signature-${def.name}` };
    const handle: SignatureHandle = {
        kind: "signature",
        def,
        phase: () => phase,
        busy: () => !released && (phase === "windup" || phase === "charging"),
        interrupt: () => {
            if (phase === "windup") interrupted = true;
        },
        trigger: () => {
            const aim = target() ?? scene.player;
            if (released || !aim || phase === "windup") return false;
            if (phase === "charging") finishCharge();
            if (!claimTelegraph(scene, capKey(aim), handle)) return false;
            begin(aim);
            return true;
        },
        makeReady: () => {
            if (phase === "cooldown") phase = "ready";
            firstCooldownMs = null;
            readyAt = null;
        },
        cooldownLeft: () => {
            if (phase === "ready") return 0;
            if (firstCooldownMs !== null) return firstCooldownMs / 1000;
            return readyAt === null ? 0 : Math.max(0, readyAt - now) / 1000;
        },
        telegraph: () =>
            phase === "windup"
                ? { zones, fill: Math.min(1, elapsedMs() / windupMs), windup: windupMs / 1000 }
                : null,
        cleanup: () => {
            if (released) return;
            released = true;
            scene.events?.off("update", update);
            chargeTween?.remove();
            chargeTween = null;
            endControl();
            endWindup();
        },
    };

    scene.events.on("update", update);
    return handle;
}
