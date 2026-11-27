import { GameObjects } from "phaser";
import { SPELL_VALUES } from "@/lib/spellValues";
import { levelFactor } from "@/lib/levelScaling";
import { spellDefDefaults } from "@/types/game";
import type { SpellOptions, TargetType } from "@/types/game";
import type Enemy from "@entities/Enemy/Enemy";
import { ENEMY_DOT_TICK } from "@entities/Enemy/events";
import type { DotTickEvent } from "@entities/Enemy/events";
import { ENEMY_DOT_DEFS } from "@entities/UI/baneDefs";
import AreaEffect from "../Weapons/AreaEffect";
import Spell from "./Spell";
import { spellSource } from "@entities/Enemy/events";
import { playerEffectDuration } from "@helpers/playerEffectBonuses";

// One placed cloud: where it sits, so DoT ticks can ask "is this enemy inside?".
interface Cloud {
    item: AreaEffect;
    x: number;
    y: number;
}

/**
 * Ground cloud (placeable AreaEffect, enemies only). Enemies inside carry one
 * Miasma poison, applied on entry and refreshed while they stay, so it lingers
 * `duration` s after they leave; overlapping clouds share it. No direct hit.
 * While inside any cloud an enemy takes +20% from every DoT tick (any source):
 * the extra is a second hit of that share, on the enemy DoT tick event.
 */
class Miasma extends Spell {
    public type = "magic";
    // No placement ring while primed (as Entangle); the cloud shows on cast.
    public hidePrimeRing = true;
    public radius: number = SPELL_VALUES.Miasma.radius;
    // Level-scaled fields, recomputed by applyLevel().
    public lifespan: number = SPELL_VALUES.Miasma.lifespan;
    public poisonPerTick: number = SPELL_VALUES.Miasma.poisonPerTick;
    public duration: number = SPELL_VALUES.Miasma.duration;
    public clouds: Cloud[] = [];
    // Scene time (ms) each enemy was last seen inside a cloud, by uuid.
    public lastSeen = new Map<string, number>();
    private listening = false;

    constructor(config: SpellOptions) {
        super({
            name: "miasma",
            ...spellDefDefaults("Miasma"),
            aoeRadius: SPELL_VALUES.Miasma.radius,
            ...config,
        });
        this.hasAnimation = false;
        this.applyLevel();
    }

    applyLevel(): void {
        const { lifespan, poisonPerTick, duration } = SPELL_VALUES.Miasma;
        this.lifespan = lifespan * levelFactor(this.spellType, "lifespan", this.level);
        this.poisonPerTick =
            poisonPerTick * levelFactor(this.spellType, "poisonPerTick", this.level);
        // The poison a cloud leaves: whole poison ticks with the effect-duration bonus.
        this.duration = playerEffectDuration(
            this.spellType,
            duration,
            this.level,
            ENEMY_DOT_DEFS.poison.tick.intervalMs / 1000
        );
    }

    effect(target: TargetType | undefined): void {
        const point = target && "x" in target && "y" in target ? target : undefined;
        if (!point) return;
        const x = point.x as number;
        const y = point.y as number;

        if (!this.listening) {
            this.scene.events.on(ENEMY_DOT_TICK, this.onDotTick, this);
            this.listening = true;
        }

        const item = new AreaEffect(this.scene, x, y, this.lifespan, this.radius, {
            texture: "miasma",
            targets: "enemies",
            interval: SPELL_VALUES.Miasma.interval,
        });
        const cloud: Cloud = { item, x: item.x, y: item.y };
        this.clouds.push(cloud);
        item.on("enemy:area:overlap", this.poison, this);
        // The effect's own listeners go with it; just forget the cloud.
        item.once(GameObjects.Events.DESTROY, () => {
            this.clouds = this.clouds.filter((c) => c !== cloud);
        });
    }

    // Overlap, once per interval per enemy per cloud. One poison per enemy:
    // applied when it is new (or has lapsed), otherwise refreshed.
    poison(enemy: Enemy): void {
        if (!enemy.alive) return;
        const now = this.scene.time.now;
        const durationMs = this.duration * 1000;
        const last = this.lastSeen.get(enemy.uuid);
        if (last === undefined || now - last >= durationMs) {
            enemy.banes.applyDot({
                kind: "poison",
                source: "player",
                damage: this.poisonPerTick,
                durationMs,
            });
        } else {
            enemy.banes.refreshDots("poison", "player");
        }
        this.lastSeen.set(enemy.uuid, now);
        this.prune(now, durationMs);
    }

    // Forget enemies whose poison has lapsed, so the map stays small.
    private prune(now: number, durationMs: number): void {
        for (const [uuid, last] of this.lastSeen) {
            if (now - last >= durationMs) this.lastSeen.delete(uuid);
        }
    }

    isInside(enemy: Enemy): boolean {
        return this.clouds.some(
            (cloud) => Math.hypot(enemy.x - cloud.x, enemy.y - cloud.y) <= this.radius
        );
    }

    // +20% of every DoT tick (any kind or source) landing on an enemy in a cloud.
    onDotTick({ target, kind, source, damage }: DotTickEvent<Enemy>): void {
        if (!this.clouds.length || !target.alive || target.health.getValue() <= 0) return;
        if (!this.isInside(target)) return;
        target.hit({
            power: damage * SPELL_VALUES.Miasma.dotBonus,
            type: ENEMY_DOT_DEFS[kind].tick.type,
            by: { killer: source, tags: [kind] },
            source: spellSource(this.spellType),
        });
    }

    // Spell calls these hooks inside super(), before subclass fields exist; the
    // cloud is the AreaEffect sprite, so there is no spritesheet to register.
    setAnimation(): void {}
    startAnimation(): void {}
    animationUpdate(): void {}

    // Idempotent: runs on SHUTDOWN and on destroy.
    cleanup(): void {
        // After a destroy-first pass the scene is gone: everything was released.
        if (this.scene) this.scene.events.off(ENEMY_DOT_TICK, this.onDotTick, this);
        this.listening = false;
        [...this.clouds].forEach(({ item }) => {
            if (item.active) item.destroy();
        });
        this.clouds = [];
        this.lastSeen.clear();
        super.cleanup();
    }
}

export default Miasma;
