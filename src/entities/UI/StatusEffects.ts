import { GameObjects, Scene, Time } from "phaser";
import type Enemy from "@entities/Enemy/Enemy";
import type { EnemyBaneKind } from "./baneDefs";

// A stat modifier is either a flat value or a function of the matching base
// stat (e.g. `(bs) => bs * 0.2`). resolveStats() collapses these against a
// base-stats object into plain numbers.
export type EffectValue = number | ((baseStat: number) => number);

// The shape StatusEffects relies on from the spells it tracks. Effects are
// Phaser GameObjects (Spell extends GameObjects.Sprite) carrying the extra
// status-effect metadata, so the tracked type is the intersection.
export interface StatusEffect extends GameObjects.GameObject {
    name: string;
    duration: number;
    value: Record<string, EffectValue>;
    refreshDuration?(): void;
    // Player boons: incoming sustain only; never written into global stats.
    healingReceivedMultiplier?: number;
    shieldGainMultiplier?: number;
    // Banes only: while any active bane sets this, the enemy can neither move
    // nor attack (see Banes.stunned / Enemy.update).
    stun?: boolean;
    // Banes only: a stun that is also `frozen` (#698). Frozen counts as
    // stunned; reactions can read it (Enemy.isFrozen) or end it early.
    frozen?: boolean;
    // Semantic interaction tag, independent of the source spell name.
    kind?: EnemyBaneKind;
    // Duration resistance only; frozen belongs to the stun family (#108).
    cc?: "slow" | "root" | "stun" | "frozen";
    // Source-owned cleanup when any enemy bane is consumed early.
    onConsumed?(enemy: Enemy): void;
    // Optional source-owned visual cleanup when an enemy slow is consumed early.
    onSlowConsumed?(enemy: Enemy): void;
}

// The owning entity is the Player (for Boons) or an Enemy (for Banes); it is
// kept generic so each subclass can read its own concrete stats shape. Boons
// ignore the entity entirely in favour of the store; Banes read its stats.
abstract class StatusEffects<TEntity = unknown> extends GameObjects.Group {
    public timers: Record<string, Time.TimerEvent>;
    public entity: TEntity;

    constructor(scene: Scene, entity: TEntity) {
        super(scene);
        this.timers = {};
        this.entity = entity;
    }

    addEffect(effect: StatusEffect): void {
        if (this.timers[effect.name]) this.timers[effect.name].remove();

        const timer_config = {
            delay: this.durationFor(effect) * 1000,
            callback: this.removeEffect,
            callbackScope: this,
            args: [effect],
        };
        this.timers[effect.name] = this.scene.time.addEvent(timer_config);

        this.add(effect);
        this.calculate(this.getChildren() as StatusEffect[]);
    }

    protected durationFor(effect: StatusEffect): number {
        return effect.duration;
    }

    removeEffect(effect: StatusEffect): void {
        this.remove(effect);
        this.calculate(this.getChildren() as StatusEffect[]);
    }

    // Idempotent. Pending expiry timers live on the scene clock and would
    // otherwise fire calculate() against a torn-down owner.
    cleanup(): void {
        Object.values(this.timers).forEach((timer) => timer.remove());
        this.timers = {};
    }

    resolveStats(
        keys: Record<string, EffectValue>,
        stats: Record<string, number | string | undefined>
    ): Record<string, number> {
        const resolved: Record<string, number> = {};
        Object.keys(keys).forEach((key) => {
            const entry = keys[key];
            resolved[key] = typeof entry === "function" ? entry(stats[key] as number) : entry;
        });
        return resolved;
    }

    // Defined by the Banes/Boons subclasses; the base class never modifies
    // stats itself (it is abstract and is never instantiated directly).
    abstract calculate(effects: StatusEffect[]): void;
}

export default StatusEffects;
