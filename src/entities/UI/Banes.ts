import StatusEffects, { EffectValue, StatusEffect } from "./StatusEffects";
import type Enemy from "@entities/Enemy/Enemy";
import type { BaneKind } from "./baneDefs";
import { applyCC } from "@entities/Enemy/applyCC";

// EnemyStats has fixed keys (no index signature); banes resolve into a
// dynamic stat map, so read/write through a string-indexable view. This is a
// type-only narrowing — the runtime values are the same numeric stats.
type IndexableStats = Record<string, number | string | undefined>;

class Banes extends StatusEffects<Enemy> {
    public stunned = false;
    // Untimed stat boons from allies (#629), keyed by their source (e.g. a
    // hasting support mob) and held until that source clears them. Created on
    // first use: none until a support ability grants one.
    private boons: Map<object, Record<string, EffectValue>> | undefined;

    addEffect(bane: StatusEffect): void {
        super.addEffect(bane);
    }

    hasKind(kind: BaneKind): boolean {
        return (this.getChildren() as StatusEffect[]).some((bane) => bane.kind === kind);
    }

    hasSlow(): boolean {
        return (this.getChildren() as StatusEffect[]).some(
            (bane) => bane.cc === "slow" || bane.kind === "slow"
        );
    }

    /** Consume every explicitly tagged slow, keeping stuns and other modifiers. */
    consumeSlows(): void {
        const slows = (this.getChildren() as StatusEffect[]).filter(
            (bane) => bane.cc === "slow" || bane.kind === "slow"
        );
        for (const bane of slows) {
            this.timers[bane.name]?.remove();
            delete this.timers[bane.name];
            this.remove(bane);
        }
        if (!slows.length) return;
        this.calculate(this.getChildren() as StatusEffect[]);
        for (const bane of slows) bane.onSlowConsumed?.(this.entity);
    }

    protected override durationFor(bane: StatusEffect): number {
        return bane.cc || bane.stun ? applyCC(this.entity, bane.duration) : bane.duration;
    }

    /** Grants (or replaces) `source`'s boon and recalculates the stats. */
    setBoon(source: object, value: Record<string, EffectValue>): void {
        this.boons ??= new Map();
        this.boons.set(source, value);
        this.calculate(this.getChildren() as StatusEffect[]);
    }

    /** Clears `source`'s boon, if any, and recalculates. Idempotent. */
    clearBoon(source: object): void {
        if (!this.boons?.delete(source)) return;
        this.calculate(this.getChildren() as StatusEffect[]);
    }

    hasBoon(source: object): boolean {
        return this.boons?.has(source) ?? false;
    }

    calculate(banes: StatusEffect[]): void {
        // Rebuild from a fresh copy of the base stats every time: aliasing
        // base_stats let later banes overwrite it permanently, and stale
        // modifiers from expired banes lingered while others were active.
        this.entity.stats = { ...this.entity.base_stats };
        this.stunned = banes.some((bane) => bane.stun === true);
        const stats = this.entity.stats as unknown as IndexableStats;
        const base_stats = this.entity.base_stats as unknown as IndexableStats;
        banes.forEach((bane) => {
            Object.entries(this.resolveStats(bane.value, base_stats)).forEach((stat) => {
                stats[stat[0]] = (base_stats[stat[0]] as number) + stat[1];
            });
        });
        this.applyBoons(stats, base_stats);
    }

    // Boons add on top of the banes. They do not stack: per stat, only the
    // strongest (largest magnitude) modifier applies.
    private applyBoons(stats: IndexableStats, base_stats: IndexableStats): void {
        if (!this.boons?.size) return;
        const strongest: Record<string, number> = {};
        this.boons.forEach((value) => {
            Object.entries(this.resolveStats(value, base_stats)).forEach(([key, mod]) => {
                if (Math.abs(mod) > Math.abs(strongest[key] ?? 0)) strongest[key] = mod;
            });
        });
        Object.entries(strongest).forEach(([key, mod]) => {
            stats[key] = (stats[key] as number) + mod;
        });
    }
}

export default Banes;
