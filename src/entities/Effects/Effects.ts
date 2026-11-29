import type { Time } from "phaser";
import { EFFECT_DEFS } from "./effectDefs";
import type {
    EffectCC,
    EffectDefinition,
    EffectId,
    EffectPolarity,
    EffectRequest,
} from "./effectDefs";

type StatRecord = Record<string, number | string | undefined>;
type Clock = Pick<Time.Clock, "addEvent">;
type Source = object | string;

/** One live application: what it is and who applied it. */
export interface ActiveEffect {
    readonly def: EffectDefinition;
    readonly source: Source | undefined;
}

/** Read-only view of one ticking slot (a DoT from one source). */
export interface ActiveTick extends ActiveEffect {
    stacks: number;
    /** Damage the next tick deals (every stack). */
    damagePerTick: number;
    intervalMs: number;
    /** Until the last stack expires. */
    remainingMs: number;
    /** Damage still due before every stack expires. */
    remainingDamage: number;
}

interface Stack {
    damage: number;
    durationMs: number;
    // Only `independent` stacks own a timer; the others share the entry's.
    expiry?: Time.TimerEvent;
}

interface Entry extends ActiveEffect {
    readonly key: Source;
    /** Shared expiry (every effect but `independent` ticking ones). */
    timer?: Time.TimerEvent;
    onConsumed?: () => void;
    onRefresh?: () => void;
    /** The duration it was (last) applied with. */
    durationMs: number;
    // Ticking effects only.
    tickTimer?: Time.TimerEvent;
    stacks?: Stack[];
}

export interface EffectFilter {
    id?: EffectId;
    polarity?: EffectPolarity;
    source?: Source;
    /** Any further test on the definition (e.g. a cc or kind tag). */
    where?: (def: EffectDefinition) => boolean;
}

export interface EffectsOptions {
    /**
     * CC durations are multiplied by this (boss resistance #108, the player's
     * CC reduction). Given the application, so an owner can exempt some. Default 1.
     */
    ccDurationMult?: (request: EffectRequest) => number;
    /** A ticking effect's pulse: `damage` is every stack's, summed. */
    onTick?: (effect: ActiveEffect, damage: number) => void;
}

// Slot keys: `refresh` effects share one slot per id; `strongest` and
// `perSource` ones get one per source (unsourced applications share NO_SOURCE).
const SHARED = {};
const NO_SOURCE = {};

const matches = (effect: ActiveEffect, filter: EffectFilter): boolean =>
    (filter.id === undefined || effect.def.id === filter.id) &&
    (filter.polarity === undefined || effect.def.polarity === filter.polarity) &&
    (filter.source === undefined || effect.source === filter.source) &&
    (filter.where === undefined || filter.where(effect.def));

const dispellable = (effect: Entry): boolean => effect.def.dispellable !== false;
const view = ({ def, source }: ActiveEffect): ActiveEffect => ({ def, source });

/** True for effects that pulse damage (DoTs). */
export const isTicking = (def: EffectDefinition): boolean => def.tick !== undefined;

/**
 * Unified status effects (#639) on one entity. Every effect is timed (expiry
 * on the given scene clock); auras and conditions stay up by re-applying (see
 * maintain()). Stat deltas resolve on read, so expiry reverts them exactly.
 * Ticking effects (DoTs, #702) keep one looping tick timer per slot, anchored
 * to its first application, so re-applying never delays or skips a tick; the
 * stacking rule only governs damage and expiry. `onChange` runs whenever the
 * active set changes, for the owner to recompute.
 */
class Effects {
    private readonly active = new Map<EffectId, Map<Source, Entry>>();
    private released = false;

    constructor(
        private readonly clock: Clock,
        private readonly onChange: () => void,
        private readonly options: EffectsOptions = {}
    ) {}

    apply(request: EffectRequest): void {
        if (this.released) return;
        const base = EFFECT_DEFS[request.id];
        const def: EffectDefinition = {
            ...base,
            durationMs: request.durationMs ?? base.durationMs,
            stats: request.stats ?? base.stats,
            damageTakenPct: request.damageTakenPct ?? base.damageTakenPct,
            tick: request.tick ?? base.tick,
        };
        const durationMs = (def.durationMs ?? 0) * (def.cc ? this.ccDurationMult(request) : 1);
        if (!(durationMs > 0)) return;

        const key =
            def.stacking === "strongest" || def.perSource ? (request.source ?? NO_SOURCE) : SHARED;
        let slots = this.active.get(def.id);
        if (!slots) this.active.set(def.id, (slots = new Map()));
        if (def.tick) {
            this.applyTick(slots, key, def, durationMs, request);
            return;
        }
        slots.get(key)?.timer?.remove();

        const entry: Entry = {
            def,
            source: request.source,
            key,
            durationMs,
            onConsumed: request.onConsumed,
            onRefresh: request.onRefresh,
        };
        this.setExpiry(entry, durationMs);
        slots.set(key, entry);
        // Every application notifies (a refresh moves the expiry a mirror shows).
        this.onChange();
    }

    has(id: EffectId, source?: Source): boolean {
        return this.entries().some((effect) => matches(effect, { id, source }));
    }

    /** True while any active effect matches. */
    some(filter: EffectFilter): boolean {
        return this.entries().some((effect) => matches(effect, filter));
    }

    hasCC(cc: EffectCC): boolean {
        return this.entries().some((effect) => effect.def.cc === cc);
    }

    /** Snapshot of the active applications matching `filter` (all by default). */
    list(filter: EffectFilter = {}): ActiveEffect[] {
        return this.matching(filter).map(view);
    }

    /** Matching applications with the duration they were applied with and the time left. */
    timed(
        filter: EffectFilter = {}
    ): Array<ActiveEffect & { durationMs: number; remainingMs: number }> {
        return this.matching(filter).map((entry) => ({
            ...view(entry),
            durationMs: entry.durationMs,
            remainingMs: Math.max(
                0,
                ...(entry.stacks ?? [{ expiry: undefined } as Stack]).map((stack) =>
                    this.stackRemaining(entry, stack)
                )
            ),
        }));
    }

    /** Every matching ticking slot, with its stacks and the damage still due. */
    ticks(filter: EffectFilter = {}): ActiveTick[] {
        return this.matching(filter).flatMap((entry) => {
            const { tick } = entry.def;
            if (!tick || !entry.stacks || !entry.tickTimer) return [];
            const remaining = entry.stacks.map((stack) => this.stackRemaining(entry, stack));
            const next = entry.tickTimer.getRemaining();
            const interval = tick.intervalMs;
            return [
                {
                    ...view(entry),
                    stacks: entry.stacks.length,
                    damagePerTick: this.tickDamage(entry),
                    intervalMs: interval,
                    remainingMs: Math.max(0, ...remaining),
                    remainingDamage: entry.stacks.reduce((sum, stack, i) => {
                        // remaining is mapped 1:1 from entry.stacks.
                        const left = remaining[i]!;
                        const ticks = left >= next ? Math.floor((left - next) / interval) + 1 : 0;
                        return sum + ticks * stack.damage;
                    }, 0),
                },
            ];
        });
    }

    /**
     * Refreshes matching ticking effects: every timer goes back to the
     * duration it was applied with, never shorter than it already is.
     */
    refreshTicks(filter: EffectFilter = {}): void {
        for (const entry of this.matching(filter)) {
            if (!entry.stacks) continue;
            if (entry.timer) {
                this.setExpiry(entry, Math.max(entry.timer.getRemaining(), entry.durationMs));
            }
            for (const stack of entry.stacks) {
                if (!stack.expiry) continue;
                this.setStackExpiry(
                    entry,
                    stack,
                    Math.max(stack.expiry.getRemaining(), stack.durationMs)
                );
            }
        }
    }

    /**
     * Restarts matching (non-ticking) effects at the duration they were
     * applied with, then runs each one's onRefresh.
     */
    refresh(filter: EffectFilter = {}): void {
        const entries = this.matching(filter).filter((entry) => !entry.stacks);
        for (const entry of entries) this.setExpiry(entry, entry.durationMs);
        for (const entry of entries) entry.onRefresh?.();
        if (entries.length) this.onChange();
    }

    /**
     * Adds `ms` to the remaining time of matching (non-ticking) effects, on
     * top of what is left (not a restart). Mirrors are notified.
     */
    extend(filter: EffectFilter, ms: number): void {
        if (!(ms > 0)) return;
        const entries = this.matching(filter).filter((entry) => !entry.stacks && entry.timer);
        for (const entry of entries) {
            this.setExpiry(entry, Math.max(0, entry.timer!.getRemaining()) + ms);
        }
        if (entries.length) this.onChange();
    }

    /** Removes every match (all if no filter); returns how many. */
    remove(filter: EffectFilter = {}): number {
        return this.drop(this.matching(filter));
    }

    /** As remove(), but skips effects defined as not dispellable. */
    dispel(filter: EffectFilter = {}): number {
        return this.drop(this.matching(filter).filter(dispellable));
    }

    /**
     * As dispel(), then runs each removed application's onConsumed, after the
     * recompute so callbacks see the new state. Returns what was consumed.
     */
    consume(filter: EffectFilter = {}): ActiveEffect[] {
        const consumed = this.matching(filter).filter(dispellable);
        this.drop(consumed);
        for (const effect of consumed) effect.onConsumed?.();
        return consumed.map(view);
    }

    /**
     * Summed stat deltas of every active effect, functions resolved against
     * `base`. Within a `strongest` id, each stat takes its largest-magnitude delta.
     */
    deltas(base: StatRecord): Record<string, number> {
        const total: Record<string, number> = {};
        for (const slots of this.active.values()) {
            const per: Record<string, number> = {};
            for (const { def } of slots.values()) {
                const strongest = def.stacking === "strongest";
                for (const [key, value] of Object.entries(def.stats ?? {})) {
                    const stat = base[key];
                    if (typeof stat !== "number") continue;
                    const delta = typeof value === "function" ? value(stat) : value;
                    if (!strongest) per[key] = (per[key] ?? 0) + delta;
                    else if (Math.abs(delta) > Math.abs(per[key] ?? 0)) per[key] = delta;
                }
            }
            for (const [key, delta] of Object.entries(per)) {
                total[key] = (total[key] ?? 0) + delta;
            }
        }
        return total;
    }

    /** Damage-taken multiplier of every active effect (×1 with none), summed in percent. */
    damageTakenMultiplier(): number {
        let pct = 0;
        for (const slots of this.active.values()) {
            for (const { def } of slots.values()) pct += def.damageTakenPct ?? 0;
        }
        return 1 + pct / 100;
    }

    /** Idempotent: releases every timer; later applications are ignored. */
    cleanup(): void {
        this.released = true;
        for (const effect of this.entries()) this.release(effect);
        this.active.clear();
    }

    private applyTick(
        slots: Map<Source, Entry>,
        key: Source,
        def: EffectDefinition,
        durationMs: number,
        request: EffectRequest
    ): void {
        const tick = def.tick!;
        if (!(tick.intervalMs > 0)) return;
        const stack: Stack = { damage: request.damage ?? tick.damage, durationMs };
        const entry = slots.get(key);
        if (!entry) {
            slots.set(key, this.open(def, request, key, stack));
            this.onChange();
            return;
        }
        switch (def.stacking) {
            case "independent":
                entry.stacks!.push(stack);
                this.setStackExpiry(entry, stack, durationMs);
                break;
            case "group": {
                if (entry.stacks!.length < (def.maxStacks ?? Infinity)) entry.stacks!.push(stack);
                const remaining = entry.timer?.getRemaining() ?? 0;
                this.setExpiry(entry, remaining + (def.extendMs ?? 0));
                break;
            }
            default:
                // Newer values win; the tick cadence stays the first application's
                // unless the definition restarts it (added before the expiry, see open()).
                (entry as { def: EffectDefinition }).def = def;
                if (def.retick) {
                    entry.tickTimer?.remove();
                    entry.tickTimer = this.addTickTimer(entry);
                }
                entry.stacks = [stack];
                entry.durationMs = durationMs;
                this.setExpiry(entry, durationMs);
        }
        this.onChange();
    }

    private open(def: EffectDefinition, request: EffectRequest, key: Source, stack: Stack): Entry {
        const entry: Entry = {
            def,
            source: request.source,
            key,
            durationMs: stack.durationMs,
            onConsumed: request.onConsumed,
            stacks: [stack],
        };
        // The tick timer is added before any expiry timer so that, when the
        // last tick lands on the expiry frame, the clock fires it first.
        entry.tickTimer = this.addTickTimer(entry);
        if (def.stacking === "independent") this.setStackExpiry(entry, stack, stack.durationMs);
        else this.setExpiry(entry, stack.durationMs);
        return entry;
    }

    private addTickTimer(entry: Entry): Time.TimerEvent {
        return this.clock.addEvent({
            delay: entry.def.tick!.intervalMs,
            loop: true,
            callback: () => this.tick(entry),
        });
    }

    private tick(entry: Entry): void {
        if (!this.isLive(entry)) return;
        const damage = this.tickDamage(entry);
        if (damage > 0) this.options.onTick?.(view(entry), damage);
    }

    private tickDamage(entry: Entry): number {
        return (entry.stacks ?? []).reduce((sum, stack) => sum + stack.damage, 0);
    }

    private stackRemaining(entry: Entry, stack: Stack): number {
        return Math.max(0, (stack.expiry ?? entry.timer)?.getRemaining?.() ?? 0);
    }

    private setExpiry(entry: Entry, delay: number): void {
        entry.timer?.remove();
        const timer = this.clock.addEvent({
            delay,
            callback: () => {
                if (entry.timer === timer && this.isLive(entry)) this.drop([entry]);
            },
        });
        entry.timer = timer;
    }

    private setStackExpiry(entry: Entry, stack: Stack, delay: number): void {
        stack.expiry?.remove();
        const timer = this.clock.addEvent({
            delay,
            callback: () => {
                if (stack.expiry !== timer || !entry.stacks) return;
                entry.stacks = entry.stacks.filter((s) => s !== stack);
                if (!entry.stacks.length && this.isLive(entry)) this.drop([entry]);
            },
        });
        stack.expiry = timer;
    }

    private isLive(entry: Entry): boolean {
        return this.active.get(entry.def.id)?.get(entry.key) === entry;
    }

    private ccDurationMult(request: EffectRequest): number {
        return this.options.ccDurationMult?.(request) ?? 1;
    }

    private entries(): Entry[] {
        return [...this.active.values()].flatMap((slots) => [...slots.values()]);
    }

    private matching(filter: EffectFilter): Entry[] {
        return this.entries().filter((effect) => matches(effect, filter));
    }

    private release(entry: Entry): void {
        entry.timer?.remove();
        entry.tickTimer?.remove();
        entry.stacks?.forEach((stack) => stack.expiry?.remove());
        if (entry.stacks) entry.stacks = [];
    }

    private drop(effects: Entry[]): number {
        for (const effect of effects) {
            this.release(effect);
            const slots = this.active.get(effect.def.id);
            if (slots?.get(effect.key) === effect) slots.delete(effect.key);
            if (slots?.size === 0) this.active.delete(effect.def.id);
        }
        if (effects.length) this.onChange();
        return effects.length;
    }
}

export default Effects;
