import { modifyBaneStats } from "@/lib/playerBaneStats";
import StatusEffects from "./StatusEffects";
import { resolveBane } from "./baneDefs";
import type { BaneDef, BaneKind, BaneRequest, DotTick } from "./baneDefs";

type StatRecord = Record<string, number | string | undefined>;

/** What a timed bane needs from whatever carries it: the player or a minion (#731). */
export interface BaneHolder {
    alive: boolean;
    // A DoT tick's damage, shown as combat text of `type`.
    takeDamage(damage: number, type?: string): void;
}

export interface ActiveEntry {
    def: BaneDef;
    expiresAt: number;
}

const tickKey = (kind: BaneKind) => `${kind}:tick`;

/**
 * Data-defined banes (BANE_DEFS, #624) on any BaneHolder, on the shared
 * StatusEffects base. One entry per kind — reapplying refreshes duration and
 * values rather than stacking. Stat deltas are resolved on read (modify()), so
 * they never touch the stored stats and revert exactly on expiry. DoT ticks
 * hit the holder through takeDamage.
 *
 * Timers live on the inherited `timers` map (keys `kind` and `kind:tick`) on
 * scene.time, so they pause with the scene and cleanup() removes them.
 * Subclasses hook `changed()` (PlayerBanes mirrors to Redux and re-issues
 * move speed).
 */
class TimedBanes<TEntity extends BaneHolder = BaneHolder> extends StatusEffects<TEntity> {
    public effects: Map<BaneKind, ActiveEntry> = new Map();

    apply(request: BaneRequest): void {
        const def = resolveBane(request);
        if (!(def.durationMs > 0)) return;
        const { kind } = def;
        this.clearTimers(kind);

        // The tick timer is added before the expiry timer so that, when the
        // last tick lands on the expiry frame, the clock fires it first.
        const { tick } = def;
        const ticks =
            tick && tick.intervalMs > 0 ? Math.floor(def.durationMs / tick.intervalMs) : 0;
        if (tick && ticks > 0) {
            this.timers[tickKey(kind)] = this.scene.time.addEvent({
                delay: tick.intervalMs,
                repeat: ticks - 1,
                callback: this.tick,
                callbackScope: this,
                args: [tick],
            });
        }
        this.timers[kind] = this.scene.time.addEvent({
            delay: def.durationMs,
            callback: this.expire,
            callbackScope: this,
            args: [kind],
        });

        this.effects.set(kind, { def, expiresAt: this.scene.time.now + def.durationMs });
        this.changed(def);
    }

    has(kind: BaneKind): boolean {
        return this.effects.has(kind);
    }

    expire(kind: BaneKind): void {
        const entry = this.effects.get(kind);
        this.clearTimers(kind);
        if (!entry) return;
        this.effects.delete(kind);
        this.changed(entry.def);
    }

    tick(tick: DotTick): void {
        if (!this.entity.alive) return;
        this.entity.takeDamage(tick.damage, tick.type);
    }

    /** `stats` with every active bane's deltas applied (floored at 0). */
    modify<T extends StatRecord>(stats: T): T {
        return modifyBaneStats(stats, this.statModifiers());
    }

    protected statModifiers() {
        return [...this.effects.values()].map(({ def }) => def.stats ?? {});
    }

    // Recompute step: stat deltas are resolved on read, so nothing to do here.
    calculate(): void {}

    // Idempotent: timers removed by the base, effects cleared.
    cleanup(): void {
        super.cleanup();
        this.effects.clear();
    }

    protected changed(_def: BaneDef): void {
        this.calculate();
    }

    private clearTimers(kind: BaneKind): void {
        [kind, tickKey(kind)].forEach((key) => {
            this.timers[key]?.remove();
            delete this.timers[key];
        });
    }
}

export default TimedBanes;
