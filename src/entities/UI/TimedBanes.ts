import { modifyBaneStats } from "@/lib/playerBaneStats";
import StatusEffects from "./StatusEffects";
import { resolveBane } from "./baneDefs";
import type { BaneDef, BaneKind, BaneRequest, DotTick } from "./baneDefs";
import type { EffectValue } from "./StatusEffects";
import type { Time } from "phaser";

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

/** One owner's speed penalty; no spell identity or persistent state is needed. */
export interface OwnedSlowRequest {
    durationMs: number;
    speed: EffectValue;
}

interface OwnedSlowEntry extends ActiveEntry {
    timer?: Time.TimerEvent;
}

const tickKey = (kind: BaneKind) => `${kind}:tick`;

/**
 * Data-defined banes (BANE_DEFS, #624) on any BaneHolder, on the shared
 * StatusEffects base. Legacy calls keep one entry per kind; owned slows have
 * independent timers and only the strongest speed penalty applies. Stat deltas
 * are resolved on read (modify()), so they never touch the stored stats and
 * revert exactly on expiry. DoT ticks hit the holder through takeDamage.
 *
 * Timers live on the inherited `timers` map (keys `kind` and `kind:tick`) on
 * scene.time; owned slow entries keep their own timers on the same clock.
 * They pause with the scene and cleanup() removes them all.
 * Subclasses hook `changed()` (PlayerBanes mirrors to Redux and re-issues
 * move speed).
 */
class TimedBanes<TEntity extends BaneHolder = BaneHolder> extends StatusEffects<TEntity> {
    public effects: Map<BaneKind, ActiveEntry> = new Map();
    private ownedSlows: Map<object, OwnedSlowEntry> | undefined;

    apply(request: BaneRequest): void {
        const def = resolveBane(request);
        if (!(def.durationMs > 0)) return;
        const { kind } = def;
        this.clearTimers(kind);
        const entry = { def, expiresAt: this.scene.time.now + def.durationMs };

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
            callback: this.expireLegacy,
            callbackScope: this,
            args: [kind, entry],
        });

        this.effects.set(kind, entry);
        this.changed(def);
    }

    /** Refresh only this owner's slow, independently of the legacy hostile slot. */
    applyOwnedSlow(source: object, request: OwnedSlowRequest): void {
        if (!(request.durationMs > 0)) return;
        this.ownedSlows ??= new Map();
        this.ownedSlows.get(source)?.timer?.remove();
        const def: BaneDef = {
            kind: "slow",
            durationMs: request.durationMs,
            stats: { speed: request.speed },
        };
        const entry: OwnedSlowEntry = {
            def,
            expiresAt: this.scene.time.now + def.durationMs,
        };
        entry.timer = this.scene.time.addEvent({
            delay: def.durationMs,
            callback: () => {
                // Removed/cleansed callbacks and old refreshes cannot touch a new entry.
                if (this.ownedSlows?.get(source) === entry) this.removeOwnedSlow(source);
            },
        });
        this.ownedSlows.set(source, entry);
        this.changed(def);
    }

    /** Remove only this owner's slow. Safe after expiry, cleanse or cleanup. */
    removeOwnedSlow(source: object): void {
        const entry = this.ownedSlows?.get(source);
        if (!entry) return;
        entry.timer?.remove();
        this.ownedSlows?.delete(source);
        this.changed(entry.def);
    }

    has(kind: BaneKind): boolean {
        return this.effects.has(kind) || (kind === "slow" && this.hasOwnedSlows());
    }

    protected hasOwnedSlows(): boolean {
        return !!this.ownedSlows?.size;
    }

    expire(kind: BaneKind): void {
        const entry = this.effects.get(kind);
        this.clearTimers(kind);
        const hadOwnedSlows = kind === "slow" && !!this.ownedSlows?.size;
        if (kind === "slow") this.clearOwnedSlows();
        if (!entry && !hadOwnedSlows) return;
        this.effects.delete(kind);
        if (hadOwnedSlows) this.changed({ kind: "slow", durationMs: 0, stats: { speed: 0 } });
        else if (entry) this.changed(entry.def);
    }

    /** Remove recent applications independently, including source-owned slows. */
    removeAppliedSince(since: number): void {
        for (const [kind, entry] of this.effects) {
            if (entry.expiresAt - entry.def.durationMs < since) continue;
            this.expireLegacy(kind, entry);
        }
        for (const [source, entry] of this.ownedSlows ?? []) {
            if (entry.expiresAt - entry.def.durationMs >= since) this.removeOwnedSlow(source);
        }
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
        const modifiers = [...this.effects.values()].map(({ def }) => {
            if (def.kind !== "slow" || !def.stats) return def.stats ?? {};
            // Other legacy slow modifiers retain their existing additive behavior.
            const { speed: _speed, ...other } = def.stats;
            return other;
        });
        const slows = this.slowEntries();
        if (slows.length) {
            // Snapshot entries, but resolve values on read: previews and runtime
            // movement both use the current speed, including flat/percent crossings.
            modifiers.push({
                speed: (speed: number) => {
                    const strongest = this.strongestSlow(speed, slows);
                    return strongest ? this.slowDelta(strongest, speed) : 0;
                },
            });
        }
        return modifiers;
    }

    /** A single HUD entry represents the strongest slow; stable ties favor legacy. */
    protected mirroredEffects(speed: number): ActiveEntry[] {
        const strongest = this.strongestSlow(speed, this.slowEntries());
        const entries = [...this.effects.values()].map((entry) =>
            entry.def.kind === "slow" ? (strongest ?? entry) : entry
        );
        if (strongest && !this.effects.has("slow")) entries.push(strongest);
        return entries;
    }

    // Recompute step: stat deltas are resolved on read, so nothing to do here.
    calculate(): void {}

    // Idempotent: timers removed by the base, effects cleared.
    cleanup(): void {
        super.cleanup();
        this.effects.clear();
        this.clearOwnedSlows();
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

    private expireLegacy(kind: BaneKind, entry: ActiveEntry): void {
        if (this.effects.get(kind) !== entry) return;
        this.clearTimers(kind);
        this.effects.delete(kind);
        this.changed(entry.def);
    }

    private slowEntries(): ActiveEntry[] {
        const legacy = this.effects.get("slow");
        return [...(legacy ? [legacy] : []), ...(this.ownedSlows?.values() ?? [])];
    }

    private slowDelta({ def }: ActiveEntry, speed: number): number {
        const value = def.stats?.speed ?? 0;
        return typeof value === "function" ? value(speed) : value;
    }

    private strongestSlow(speed: number, entries: ActiveEntry[]): ActiveEntry | undefined {
        return entries.reduce<ActiveEntry | undefined>((strongest, entry) => {
            if (!strongest) return entry;
            return Math.max(0, speed + this.slowDelta(entry, speed)) <
                Math.max(0, speed + this.slowDelta(strongest, speed))
                ? entry
                : strongest;
        }, undefined);
    }

    private clearOwnedSlows(): void {
        this.ownedSlows?.forEach(({ timer }) => timer?.remove());
        this.ownedSlows?.clear();
        this.ownedSlows = undefined;
    }
}

export default TimedBanes;
