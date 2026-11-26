import type { Scene } from "phaser";
import Effects from "@entities/Effects/Effects";
import type { ActiveEffect } from "@entities/Effects/Effects";
import { baneEffectId } from "@entities/Effects/effectDefs";
import type { BaneKind, BaneRequest, ControlKind } from "./baneDefs";
import type { EffectValue } from "./StatusEffects";
import type { StatModifiers } from "@/lib/playerBaneStats";

type StatRecord = Record<string, number | string | undefined>;

/** What a timed bane needs from whatever carries it: the player or a minion (#731). */
export interface BaneHolder {
    alive: boolean;
    /**
     * CC durations scale by this (#108; the player's CC reduction); 1 (none)
     * when unset. Owned (self-inflicted) slows are exempt.
     */
    readonly cc_duration_mult?: number;
    // A DoT tick's damage, shown as combat text of `type`.
    takeDamage(damage: number, type?: string): void;
}

/** One owner's speed penalty; no spell identity or persistent state is needed. */
export interface OwnedSlowRequest {
    durationMs: number;
    speed: EffectValue;
}

/** One active bane for a mirror: its kind, applied duration and time left. */
export interface ActiveBaneEntry {
    kind: BaneKind | ControlKind;
    durationMs: number;
    remainingMs: number;
}

const SLOW = baneEffectId("slow");

/**
 * Data-defined banes (BANE_DEFS, #624) on any BaneHolder, over the unified
 * Effects engine (#639). Hostile applications keep one slot per kind (a
 * re-application refreshes it and restarts its ticks); owned slows hold their
 * own slot per owner, and only the strongest speed penalty applies. Stat
 * deltas resolve on read (modify()), so expiry reverts them exactly. DoT
 * ticks hit the holder through takeDamage. Timers are on scene.time.
 * Subclasses hook `changed()` (PlayerBanes mirrors to Redux and re-issues
 * move speed).
 */
class TimedBanes<TEntity extends BaneHolder = BaneHolder> {
    public readonly effects: Effects;

    constructor(
        public scene: Scene,
        public entity: TEntity
    ) {
        this.effects = new Effects(scene.time, () => this.changed(), {
            onTick: (effect, damage) => this.tick(effect, damage),
            // An owned slow is a spell's own cost (e.g. Granite Sigil), not control.
            ccDurationMult: ({ id, source }) =>
                id === SLOW && source !== undefined ? 1 : (entity.cc_duration_mult ?? 1),
        });
    }

    /** Stuns, roots or freezes the holder for `source` (one each per source). */
    applyControl(kind: ControlKind, source: object, durationMs: number): void {
        this.effects.apply({ id: kind, source, durationMs });
    }

    /** Ends `source`'s control of `kind` early. Safe after expiry or cleanup. */
    releaseControl(kind: ControlKind, source: object): void {
        this.effects.remove({ id: kind, source });
    }

    hasControl(kind: ControlKind): boolean {
        return this.effects.hasCC(kind);
    }

    apply(request: BaneRequest): void {
        const { kind, durationMs, stats, tick } = request;
        this.effects.apply({ id: baneEffectId(kind), durationMs, stats, tick });
    }

    /** Refresh only this owner's slow, independently of the hostile slot. */
    applyOwnedSlow(source: object, request: OwnedSlowRequest): void {
        this.effects.apply({
            id: SLOW,
            source,
            durationMs: request.durationMs,
            stats: { speed: request.speed },
        });
    }

    /** Remove only this owner's slow. Safe after expiry, cleanse or cleanup. */
    removeOwnedSlow(source: object): void {
        this.effects.remove({ id: SLOW, source });
    }

    has(kind: BaneKind): boolean {
        return this.effects.has(baneEffectId(kind));
    }

    /** Ends every bane of `kind` (owned slows included for `slow`). */
    expire(kind: BaneKind): void {
        this.effects.remove({ id: baneEffectId(kind) });
    }

    /** `stats` with every active bane's deltas applied (floored at 0). */
    modify<T extends StatRecord>(stats: T): T {
        const deltas = Object.entries(this.effects.deltas(stats));
        if (deltas.length === 0) return stats;
        const modified: StatRecord = { ...stats };
        for (const [key, delta] of deltas) {
            modified[key] = Math.max(0, (stats[key] as number) + delta);
        }
        return modified as T;
    }

    /** The active deltas as stat modifiers, resolved on read against any stats. */
    protected statModifiers(): StatModifiers[] {
        const keys = new Set(
            this.effects.list().flatMap(({ def }) => Object.keys(def.stats ?? {}))
        );
        if (!keys.size) return [];
        const modifier: StatModifiers = {};
        for (const key of keys) {
            modifier[key] = (value: number) => this.effects.deltas({ [key]: value })[key] ?? 0;
        }
        return [modifier];
    }

    /**
     * One entry per active kind for a mirror. Slows show once: the strongest
     * at `speed` (ties favour the hostile slot).
     */
    protected mirroredEffects(speed: number): ActiveBaneEntry[] {
        const entries: ActiveBaneEntry[] = [];
        let slow: { index: number; delta: number } | undefined;
        for (const timed of this.effects.timed()) {
            const kind = (timed.def.kind ?? timed.def.cc) as BaneKind | ControlKind;
            const entry = { kind, durationMs: timed.durationMs, remainingMs: timed.remainingMs };
            if (timed.def.id !== SLOW) {
                // One entry per kind: several sources' control shows the longest.
                const same = entries.findIndex((e) => e.kind === kind);
                if (same < 0) entries.push(entry);
                else if (entry.remainingMs > entries[same]!.remainingMs) entries[same] = entry;
                continue;
            }
            const value = timed.def.stats?.speed ?? 0;
            const delta = typeof value === "function" ? value(speed) : value;
            if (!slow) slow = { index: entries.push(entry) - 1, delta };
            else if (delta < slow.delta || (delta === slow.delta && !timed.source)) {
                entries[slow.index] = entry;
                slow.delta = delta;
            }
        }
        return entries;
    }

    // Recompute step: stat deltas resolve on read, so nothing to do here.
    calculate(): void {}

    // Idempotent: every timer released; later applications are ignored.
    cleanup(): void {
        this.effects.cleanup();
    }

    protected changed(): void {
        this.calculate();
    }

    private tick({ def }: ActiveEffect, damage: number): void {
        if (!this.entity.alive) return;
        this.entity.takeDamage(damage, def.tick?.type);
    }
}

export default TimedBanes;
