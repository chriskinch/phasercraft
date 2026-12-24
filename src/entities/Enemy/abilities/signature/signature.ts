import type { Physics } from "phaser";
import type Enemy from "@entities/Enemy/Enemy";
import { ENEMY_HIT_MINION } from "@entities/Minion/events";
import { BANE_DEFS, type BaneRequest } from "@entities/UI/baneDefs";
import type { OnHitAbilityDef, SignatureAbilityDef, SignatureEffect } from "@/types/game";
import type { GameSceneLike } from "@/types/scene";
import { onHitBaneRequest } from "../onHit";
import type { AbilityHandle } from "../types";
import { claimTelegraph, releaseTelegraph } from "./coordinator";
import { TelegraphView } from "./telegraph";
import { effectiveWindup } from "./tuning";
import { anyZoneContains, reachOf, zonesFor, type Point, type Zone } from "./zones";

// A telegraphed signature move (#1170, combat epic #1167). Off cooldown with
// its target in reach, the enemy holds still while a red zone fills over the
// windup; then everything inside the zone takes the hit, except a player in
// their dash's dodge window. A stun, freeze or knockback during the windup
// cancels the move and starts its cooldown. Driven by the scene's update
// event, so it pauses with the scene.

const CHARGE_MS = 220;
// How far behind its target a blinking enemy lands, in px.
const BLINK_BEHIND = 40;
// A cooldown drawn for an enemy's first move, as a share of the range: enemies
// spawned together do not all fire on sight.
const FIRST_COOLDOWN_SHARE = 0.5;
// Control source for the move's stun/root on the player.
const MOVE_SOURCE = { id: "signature-move" };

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

/** The player-side effect of a move that lands. */
function applyEffect(scene: GameSceneLike, effect: SignatureEffect): void {
    const banes = scene.player?.banes;
    if (!banes) return;
    if (effect.kind === "stun" || effect.kind === "root") {
        banes.applyControl(effect.kind, MOVE_SOURCE, effect.seconds * 1000);
        return;
    }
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
    let cooldownMs = drawCooldown(def.cooldown, FIRST_COOLDOWN_SHARE);
    let elapsedMs = 0;
    let windupMs = 0;
    let zones: Zone[] = [];
    let view: TelegraphView | null = null;
    let released = false;
    let interrupted = false;
    let chargeTween: { remove(): void } | null = null;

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

    const startCooldown = (): void => {
        phase = "cooldown";
        cooldownMs = drawCooldown(def.cooldown);
    };

    const begin = (aim: Hittable): void => {
        phase = "windup";
        interrupted = false;
        elapsedMs = 0;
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

    const strike = (): void => {
        const power = Math.round((enemy.stats.damage ?? 0) * def.damage);
        const player = scene.player;
        if (player?.alive && anyZoneContains(zones, player) && !isDodging(player)) {
            scene.events.emit("enemy:attack", power, "melee", enemy);
            if (def.effect) applyEffect(scene, def.effect);
        }
        // Player minions (#731) caught in the zone take the hit too.
        const reach = Math.max(...zones.map((z) => z.size + z.width));
        scene.allies?.within(enemy, reach * 2).forEach((minion) => {
            if (!minion.alive || !anyZoneContains(zones, minion)) return;
            minion.hit(power, enemy);
            scene.events.emit(ENEMY_HIT_MINION, power, "melee", enemy, minion);
        });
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
        chargeTween = scene.tweens.add({
            targets: enemy,
            x: end.x,
            y: end.y,
            duration: CHARGE_MS * fraction || 1,
            onComplete: () => {
                chargeTween = null;
                if (!released) startCooldown();
            },
        });
    };

    const update = (_time: number, delta: number): void => {
        if (released || !enemy.alive || enemy.state !== "spawned") return;
        if (phase === "cooldown") {
            cooldownMs -= delta;
            if (cooldownMs <= 0) phase = "ready";
        }
        if (phase === "ready") {
            const aim = target();
            if (!aim || enemy.isStunned() || enemy.isDisplaced?.()) return;
            if (enemy.distanceToTarget() > reachOf(def, enemy.attack_radius ?? 0)) return;
            if (!claimTelegraph(scene, aim, handle)) return;
            begin(aim);
            return;
        }
        if (phase !== "windup") return;
        if (interrupted || enemy.isStunned() || enemy.isDisplaced?.()) {
            endWindup();
            startCooldown();
            return;
        }
        elapsedMs += delta;
        view?.draw(Math.min(1, elapsedMs / windupMs));
        if (elapsedMs < windupMs) return;
        const line = zones[0];
        strike();
        endWindup();
        if (def.charge && line) charge(line);
        else startCooldown();
    };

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
            if (released || !aim || phase === "windup" || phase === "charging") return false;
            if (!claimTelegraph(scene, aim, handle)) return false;
            begin(aim);
            return true;
        },
        makeReady: () => {
            if (phase === "cooldown") phase = "ready";
            cooldownMs = 0;
        },
        cooldownLeft: () => (phase === "cooldown" ? Math.max(0, cooldownMs) / 1000 : 0),
        telegraph: () =>
            phase === "windup"
                ? { zones, fill: Math.min(1, elapsedMs / windupMs), windup: windupMs / 1000 }
                : null,
        cleanup: () => {
            if (released) return;
            released = true;
            scene.events?.off("update", update);
            chargeTween?.remove();
            chargeTween = null;
            endWindup();
        },
    };

    scene.events.on("update", update);
    return handle;
}
