import StatusEffects, { StatusEffect } from "./StatusEffects";
import type Enemy from "@entities/Enemy/Enemy";
import { DOT_KINDS } from "./baneDefs";
import type { EnemyBaneKind, DotKind, DotSource } from "./baneDefs";
import { applyCC } from "@entities/Enemy/applyCC";
import EnemyDots from "@entities/Enemy/EnemyDots";
import type { ActiveDot, DotRequest } from "@entities/Enemy/EnemyDots";

// EnemyStats has fixed keys (no index signature); banes resolve into a
// dynamic stat map, so read/write through a string-indexable view. This is a
// type-only narrowing — the runtime values are the same numeric stats.
type IndexableStats = Record<string, number | string | undefined>;

const isDotKind = (kind: string): kind is DotKind =>
    (DOT_KINDS as readonly string[]).includes(kind);

const isSlowBane = (bane: StatusEffect) => bane.cc === "slow" || bane.kind === "slow";
const isFrozenBane = (bane: StatusEffect) => bane.frozen === true;

class Banes extends StatusEffects<Enemy> {
    public stunned = false;
    // A frozen bane is active (#698); always also `stunned`.
    public frozen = false;
    // DoTs (#702): created on the first application, so an enemy that never
    // carries one has no timers or state for them.
    private dotTracker: EnemyDots<Enemy> | undefined;

    addEffect(bane: StatusEffect): void {
        super.addEffect(bane);
    }

    hasKind(kind: EnemyBaneKind | DotKind): boolean {
        if (isDotKind(kind) && this.dotTracker?.has(kind)) return true;
        return (this.getChildren() as StatusEffect[]).some((bane) => bane.kind === kind);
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
        const effects = this.getChildren() as StatusEffect[];
        const kinds = new Set(
            effects.map(
                (effect) =>
                    effect.kind ??
                    effect.cc ??
                    (effect.frozen ? "frozen" : effect.stun ? "stun" : effect.name)
            )
        );
        for (const dot of this.dots()) kinds.add(dot.kind);
        if (this.entity.roots?.has()) kinds.add("root");
        this.clearDots();
        this.entity.roots?.releaseAll();
        const removed = this.removeWhere(() => true);
        for (const effect of removed) {
            if (effect.onConsumed) effect.onConsumed(this.entity);
            else if (isSlowBane(effect)) effect.onSlowConsumed?.(this.entity);
        }
        return kinds.size;
    }

    hasSlow(): boolean {
        return (this.getChildren() as StatusEffect[]).some(isSlowBane);
    }

    /** Consume every explicitly tagged slow, keeping stuns and other modifiers. */
    consumeSlows(): void {
        const slows = this.removeWhere(isSlowBane);
        for (const bane of slows) bane.onSlowConsumed?.(this.entity);
    }

    /** Ends every frozen bane early (#698), keeping other stuns and modifiers. */
    endFrozen(): void {
        this.removeWhere(isFrozenBane);
    }

    // Removes matching banes and their expiry timers, then recalculates once.
    private removeWhere(match: (bane: StatusEffect) => boolean): StatusEffect[] {
        const matched = (this.getChildren() as StatusEffect[]).filter(match);
        for (const bane of matched) {
            this.timers[bane.name]?.remove();
            delete this.timers[bane.name];
            this.remove(bane);
        }
        if (matched.length) this.calculate(this.getChildren() as StatusEffect[]);
        return matched;
    }

    protected override durationFor(bane: StatusEffect): number {
        return bane.cc || bane.stun || bane.frozen
            ? applyCC(this.entity, bane.duration)
            : bane.duration;
    }

    calculate(banes: StatusEffect[]): void {
        // Rebuild from a fresh copy of the base stats every time: aliasing
        // base_stats let later banes overwrite it permanently, and stale
        // modifiers from expired banes lingered while others were active.
        this.entity.stats = { ...this.entity.base_stats };
        this.frozen = banes.some(isFrozenBane);
        this.stunned = this.frozen || banes.some((bane) => bane.stun === true);
        const stats = this.entity.stats as unknown as IndexableStats;
        const base_stats = this.entity.base_stats as unknown as IndexableStats;
        banes.forEach((bane) => {
            Object.entries(this.resolveStats(bane.value, base_stats)).forEach((stat) => {
                stats[stat[0]] = (base_stats[stat[0]] as number) + stat[1];
            });
        });
        // Unified effects (#639) add their summed deltas on top, floored at 0.
        const deltas = this.entity.effects?.deltas(base_stats) ?? {};
        Object.entries(deltas).forEach(([key, delta]) => {
            if (typeof stats[key] === "number") stats[key] = Math.max(0, stats[key] + delta);
        });
        this.entity.syncFrozenPhysics?.();
    }
}

export default Banes;
