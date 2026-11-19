import { vi } from "vitest";
import Effects from "./Effects";
import type Enemy from "@entities/Enemy/Enemy";
import type { EffectCC, EffectDefinition } from "./effectDefs";

// Test-only: a scene clock whose timers are fired by hand, and real Effects
// wired to a constructor-free Enemy the way Enemy's constructor wires them.

export interface FakeEffectTimer {
    delay: number;
    loop?: boolean;
    callback: () => void;
    remove: ReturnType<typeof vi.fn>;
}

export function fakeClock() {
    const timers: FakeEffectTimer[] = [];
    const clock = {
        addEvent: vi.fn((config: Omit<FakeEffectTimer, "remove">) => {
            const timer: FakeEffectTimer = { ...config, remove: vi.fn() };
            timers.push(timer);
            return timer;
        }),
    };
    /** Timers still pending: not removed (expired ones remove themselves). */
    const live = () => timers.filter((timer) => timer.remove.mock.calls.length === 0);
    /** Fires every live timer once (each effect expires). */
    const expireAll = (): void => {
        for (const timer of live()) timer.callback();
    };
    return { clock, timers, live, expireAll };
}

/** Gives `enemy` real Effects on `clock`; stats recompute through the enemy. */
export function attachEffects(
    enemy: Enemy,
    clock: ReturnType<typeof fakeClock>["clock"] = fakeClock().clock
): Effects {
    const effects = new Effects(clock as never, () => enemy.recalculateStats(), {
        ccDurationMult: () => enemy.cc_duration_mult,
        onTick: (effect, damage) => enemy.dotTick(effect, damage),
    });
    Object.assign(enemy, { effects });
    return effects;
}

/** A read-only Effects stand-in reporting fixed control state and debuffs. */
export function stubEffects(
    state: { stun?: boolean; frozen?: boolean; debuffs?: EffectDefinition[] } = {}
): Effects {
    return {
        hasCC: (cc: EffectCC) =>
            (cc === "stun" && state.stun === true) || (cc === "frozen" && state.frozen === true),
        some: () => false,
        list: () => (state.debuffs ?? []).map((def) => ({ def, source: undefined })),
        deltas: () => ({}),
        remove: vi.fn(() => 0),
        consume: vi.fn(() => []),
        cleanup: vi.fn(),
    } as unknown as Effects;
}
