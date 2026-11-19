import type { Time } from "phaser";
import { EFFECT_DEFS } from "./effectDefs";
import type { EffectDefinition, EffectId, EffectPolarity, EffectRequest } from "./effectDefs";

type StatRecord = Record<string, number | string | undefined>;
type Clock = Pick<Time.Clock, "addEvent">;

interface ActiveEffect {
    def: EffectDefinition;
    source: object | undefined;
    timer: Time.TimerEvent;
}

export interface EffectFilter {
    id?: EffectId;
    polarity?: EffectPolarity;
    source?: object;
}

// Slot keys: `refresh` effects share one slot per id; `strongest` ones get one
// per source (unsourced applications share NO_SOURCE).
const SHARED = {};
const NO_SOURCE = {};

const matches = (effect: ActiveEffect, filter: EffectFilter): boolean =>
    (filter.id === undefined || effect.def.id === filter.id) &&
    (filter.polarity === undefined || effect.def.polarity === filter.polarity) &&
    (filter.source === undefined || effect.source === filter.source);

/**
 * Unified status effects (#639) on one entity. Every effect is timed (expiry
 * on the given scene clock); auras and conditions stay up by re-applying (see
 * maintain()). Stat deltas resolve on read, so expiry reverts them exactly.
 * `onChange` runs whenever the active set changes, for the owner to recompute.
 */
class Effects {
    private readonly active = new Map<EffectId, Map<object, ActiveEffect>>();
    private released = false;

    constructor(
        private readonly clock: Clock,
        private readonly onChange: () => void
    ) {}

    apply(request: EffectRequest): void {
        if (this.released) return;
        const base = EFFECT_DEFS[request.id];
        const def: EffectDefinition = {
            ...base,
            durationMs: request.durationMs ?? base.durationMs,
            stats: request.stats ?? base.stats,
        };
        if (!(def.durationMs > 0)) return;

        const key = def.stacking === "strongest" ? (request.source ?? NO_SOURCE) : SHARED;
        let slots = this.active.get(def.id);
        if (!slots) this.active.set(def.id, (slots = new Map()));
        const previous = slots.get(key);
        previous?.timer.remove();

        const entry: ActiveEffect = { def, source: request.source, timer: undefined! };
        const owned = slots;
        entry.timer = this.clock.addEvent({
            delay: def.durationMs,
            callback: () => {
                if (owned.get(key) === entry) this.drop([entry]);
            },
        });
        slots.set(key, entry);
        // A maintained re-application with the same stats changes nothing.
        if (!previous || previous.def.stats !== def.stats || previous.source !== entry.source)
            this.onChange();
    }

    has(id: EffectId, source?: object): boolean {
        return this.list().some((effect) => matches(effect, { id, source }));
    }

    /** Removes every match (all if no filter); returns how many. */
    remove(filter: EffectFilter = {}): number {
        return this.drop(this.list().filter((effect) => matches(effect, filter)));
    }

    /** As remove(), but skips effects defined as not dispellable. */
    dispel(filter: EffectFilter = {}): number {
        return this.drop(
            this.list().filter(
                (effect) => effect.def.dispellable !== false && matches(effect, filter)
            )
        );
    }

    /**
     * Summed stat deltas of every active effect, functions resolved against
     * `base`. Within a `strongest` id, each stat takes its largest-magnitude delta.
     */
    deltas(base: StatRecord): Record<string, number> {
        const total: Record<string, number> = {};
        for (const slots of this.active.values()) {
            const strongest: Record<string, number> = {};
            for (const { def } of slots.values()) {
                for (const [key, value] of Object.entries(def.stats ?? {})) {
                    const stat = base[key];
                    if (typeof stat !== "number") continue;
                    const delta = typeof value === "function" ? value(stat) : value;
                    if (Math.abs(delta) > Math.abs(strongest[key] ?? 0)) strongest[key] = delta;
                }
            }
            for (const [key, delta] of Object.entries(strongest)) {
                total[key] = (total[key] ?? 0) + delta;
            }
        }
        return total;
    }

    /** Idempotent: releases every timer; later applications are ignored. */
    cleanup(): void {
        this.released = true;
        for (const effect of this.list()) effect.timer.remove();
        this.active.clear();
    }

    private list(): ActiveEffect[] {
        return [...this.active.values()].flatMap((slots) => [...slots.values()]);
    }

    private drop(effects: ActiveEffect[]): number {
        for (const effect of effects) {
            effect.timer.remove();
            const slots = this.active.get(effect.def.id);
            slots?.forEach((entry, key) => {
                if (entry === effect) slots.delete(key);
            });
            if (slots?.size === 0) this.active.delete(effect.def.id);
        }
        if (effects.length) this.onChange();
        return effects.length;
    }
}

export default Effects;
