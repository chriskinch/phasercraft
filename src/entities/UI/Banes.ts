import type { Scene } from "phaser";
import type Enemy from "@entities/Enemy/Enemy";
import type { EffectDefinition } from "@entities/Effects/effectDefs";
import { DOT_KINDS } from "./baneDefs";
import type { EnemyBaneKind, DotKind, DotSource } from "./baneDefs";
import EnemyDots from "@entities/Enemy/EnemyDots";
import type { ActiveDot, DotRequest } from "@entities/Enemy/EnemyDots";

const isDotKind = (kind: string): kind is DotKind =>
    (DOT_KINDS as readonly string[]).includes(kind);

/** A slow by its cc or by its interaction tag. */
export const isSlowEffect = (def: EffectDefinition): boolean =>
    def.cc === "slow" || def.kind === "slow";

/**
 * An enemy's DoTs (#702) and the bane reactions that span its effects, DoTs
 * and roots. Stat and control banes live on `enemy.effects` (#639).
 */
class Banes {
    // DoTs (#702): created on the first application, so an enemy that never
    // carries one has no timers or state for them.
    private dotTracker: EnemyDots<Enemy> | undefined;

    constructor(
        public scene: Scene,
        public entity: Enemy
    ) {}

    hasKind(kind: EnemyBaneKind | DotKind): boolean {
        if (isDotKind(kind) && this.dotTracker?.has(kind)) return true;
        return this.entity.effects?.some({ where: (def) => def.kind === kind }) ?? false;
    }

    /** Applies a burn, poison or bleed DoT; ignored once the enemy is dead. */
    applyDot(request: DotRequest): void {
        if (!this.entity.alive) return;
        this.dotTracker ??= new EnemyDots(this.scene.time, this.scene.events, this.entity);
        this.dotTracker.apply(request);
    }

    /** Every active DoT slot (kind × source), with stacks and remaining damage. */
    dots(): ActiveDot[] {
        return this.dotTracker?.list() ?? [];
    }

    hasDot(kind: DotKind, source?: DotSource): boolean {
        return this.dotTracker?.has(kind, source) ?? false;
    }

    /** Damage still due from matching DoTs (every kind/source if omitted). */
    remainingDotDamage(kind?: DotKind, source?: DotSource): number {
        return this.dotTracker?.remainingDamage(kind, source) ?? 0;
    }

    /** Refreshes matching DoTs' durations (see EnemyDots.refresh). */
    refreshDots(kind?: DotKind, source?: DotSource): void {
        this.dotTracker?.refresh(kind, source);
    }

    /** Removes matching DoTs (all if omitted) and their timers. Idempotent. */
    clearDots(kind?: DotKind, source?: DotSource): void {
        this.dotTracker?.clear(kind, source);
    }

    /** Consume distinct harmful effects, including DoTs and independently held roots. */
    consumeAll(): number {
        const kinds = new Set<string>(this.dots().map((dot) => dot.kind));
        if (this.entity.roots?.has()) kinds.add("root");
        this.clearDots();
        this.entity.roots?.releaseAll();
        const consumed = this.entity.effects?.consume({ polarity: "debuff" }) ?? [];
        for (const { def } of consumed) kinds.add(def.kind ?? def.cc ?? def.id);
        return kinds.size;
    }
}

export default Banes;
