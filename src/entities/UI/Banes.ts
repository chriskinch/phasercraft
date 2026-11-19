import type { Scene } from "phaser";
import type Enemy from "@entities/Enemy/Enemy";
import { isTicking } from "@entities/Effects/Effects";
import type { ActiveTick, EffectFilter } from "@entities/Effects/Effects";
import type { EffectDefinition } from "@entities/Effects/effectDefs";
import type { EnemyBaneKind, DotKind, DotSource } from "./baneDefs";

/** A slow by its cc or by its interaction tag. */
export const isSlowEffect = (def: EffectDefinition): boolean =>
    def.cc === "slow" || def.kind === "slow";

/** One DoT application: the kind and who applied it, optionally overriding the defaults. */
export interface DotRequest {
    kind: DotKind;
    source: DotSource;
    /** Damage per tick for this application (its stack). */
    damage?: number;
    durationMs?: number;
}

/** Read-only view of one DoT slot (one kind from one source). */
export interface ActiveDot {
    kind: DotKind;
    source: DotSource;
    stacks: number;
    /** Damage the next tick deals (every stack). */
    damagePerTick: number;
    intervalMs: number;
    /** Until the last stack expires. */
    remainingMs: number;
    /** Damage still due before every stack expires. */
    remainingDamage: number;
}

const dotFilter = (kind?: DotKind, source?: DotSource): EffectFilter => ({
    id: kind,
    source,
    where: isTicking,
});

const toDot = (tick: ActiveTick): ActiveDot => ({
    kind: tick.def.id as DotKind,
    source: tick.source as DotSource,
    stacks: tick.stacks,
    damagePerTick: tick.damagePerTick,
    intervalMs: tick.intervalMs,
    remainingMs: tick.remainingMs,
    remainingDamage: tick.remainingDamage,
});

/**
 * An enemy's bane reactions, over its unified effects (#639): DoTs (#702)
 * by kind and source, and consumption across effects and roots.
 */
class Banes {
    constructor(
        public scene: Scene,
        public entity: Enemy
    ) {}

    hasKind(kind: EnemyBaneKind | DotKind): boolean {
        return this.entity.effects?.some({ where: (def) => def.kind === kind }) ?? false;
    }

    /** Applies a burn, poison or bleed DoT; ignored once the enemy is dead. */
    applyDot(request: DotRequest): void {
        if (!this.entity.alive) return;
        this.entity.effects?.apply({
            id: request.kind,
            source: request.source,
            damage: request.damage,
            durationMs: request.durationMs,
        });
    }

    /** Every active DoT slot (kind × source), with stacks and remaining damage. */
    dots(): ActiveDot[] {
        return (this.entity.effects?.ticks(dotFilter()) ?? []).map(toDot);
    }

    hasDot(kind: DotKind, source?: DotSource): boolean {
        return this.entity.effects?.some(dotFilter(kind, source)) ?? false;
    }

    /** Damage still due from matching DoTs (every kind/source if omitted). */
    remainingDotDamage(kind?: DotKind, source?: DotSource): number {
        return (this.entity.effects?.ticks(dotFilter(kind, source)) ?? []).reduce(
            (sum, tick) => sum + tick.remainingDamage,
            0
        );
    }

    /** Refreshes matching DoTs back to full duration, never shortening them. */
    refreshDots(kind?: DotKind, source?: DotSource): void {
        this.entity.effects?.refreshTicks(dotFilter(kind, source));
    }

    /** Removes matching DoTs (all if omitted) without ticking them. Idempotent. */
    clearDots(kind?: DotKind, source?: DotSource): void {
        this.entity.effects?.remove(dotFilter(kind, source));
    }

    /** Consume distinct harmful effects, including DoTs and independently held roots. */
    consumeAll(): number {
        const kinds = new Set<string>();
        if (this.entity.roots?.has()) kinds.add("root");
        this.entity.roots?.releaseAll();
        const consumed = this.entity.effects?.consume({ polarity: "debuff" }) ?? [];
        for (const { def } of consumed) kinds.add(def.kind ?? def.cc ?? def.id);
        return kinds.size;
    }
}

export default Banes;
