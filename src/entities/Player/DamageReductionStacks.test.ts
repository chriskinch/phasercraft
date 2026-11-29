import { describe, expect, it, vi } from "vitest";
import type { Time } from "phaser";
import DamageReductionStacks from "./DamageReductionStacks";

// A scene clock that advances by hand: a timer fires once `now` reaches its
// due time, unless removed first.
function advancingClock() {
    let now = 0;
    const timers: { due: number; callback: () => void; removed: boolean }[] = [];
    const clock = {
        addEvent: vi.fn(({ delay, callback }: { delay: number; callback: () => void }) => {
            const timer = { due: now + delay, callback, removed: false };
            timers.push(timer);
            return {
                remove: vi.fn(() => {
                    timer.removed = true;
                }),
            } as unknown as Time.TimerEvent;
        }),
    };
    const advance = (ms: number): void => {
        now += ms;
        for (const timer of timers) {
            if (timer.removed || timer.due > now) continue;
            timer.removed = true;
            timer.callback();
        }
    };
    const pending = () => timers.filter((timer) => !timer.removed).length;
    return { clock, advance, pending };
}

const DEVOTION = { pctPerStack: 3, durationMs: 3000, maxStacks: 3 };

describe("DamageReductionStacks", () => {
    it("adds a stack per grant, capped at maxStacks", () => {
        const { clock } = advancingClock();
        const stacks = new DamageReductionStacks(clock);
        expect(stacks.total()).toBe(0);
        stacks.grant("devotion", DEVOTION);
        expect(stacks.total()).toBe(3);
        stacks.grant("devotion", DEVOTION);
        stacks.grant("devotion", DEVOTION);
        stacks.grant("devotion", DEVOTION);
        expect(stacks.stacks("devotion")).toBe(3);
        expect(stacks.total()).toBe(9);
    });

    it("drops every stack 3 s after the last grant; a grant restarts the timer", () => {
        const { clock, advance, pending } = advancingClock();
        const stacks = new DamageReductionStacks(clock);
        stacks.grant("devotion", DEVOTION);
        advance(2000);
        stacks.grant("devotion", DEVOTION);
        // The first grant's timer is replaced, not left to fire.
        expect(pending()).toBe(1);
        advance(2999);
        expect(stacks.total()).toBe(6);
        advance(1);
        expect(stacks.total()).toBe(0);
        expect(stacks.stacks("devotion")).toBe(0);
        // A fresh grant starts again at one stack.
        stacks.grant("devotion", DEVOTION);
        expect(stacks.total()).toBe(3);
    });

    it("keeps sources apart and sums them", () => {
        const { clock, advance } = advancingClock();
        const stacks = new DamageReductionStacks(clock);
        stacks.grant("a", DEVOTION);
        advance(1000);
        stacks.grant("b", { pctPerStack: 2, durationMs: 5000, maxStacks: 1 });
        expect(stacks.total()).toBe(5);
        advance(2000);
        expect(stacks.total()).toBe(2);
    });

    it("ignores a grant with no duration or no stacks", () => {
        const { clock } = advancingClock();
        const stacks = new DamageReductionStacks(clock);
        stacks.grant("devotion", { ...DEVOTION, durationMs: 0 });
        stacks.grant("devotion", { ...DEVOTION, maxStacks: 0 });
        expect(stacks.total()).toBe(0);
        expect(clock.addEvent).not.toHaveBeenCalled();
    });

    it("cleanup() releases every timer and clears the stacks; idempotent", () => {
        const { clock, pending } = advancingClock();
        const stacks = new DamageReductionStacks(clock);
        stacks.grant("a", DEVOTION);
        stacks.grant("b", DEVOTION);
        stacks.cleanup();
        stacks.cleanup();
        expect(pending()).toBe(0);
        expect(stacks.total()).toBe(0);
    });

    it("reports the live count on every grant and 0 on expiry", () => {
        const { clock, advance } = advancingClock();
        const onChange = vi.fn();
        const stacks = new DamageReductionStacks(clock, onChange);
        stacks.grant("devotion", DEVOTION);
        stacks.grant("devotion", DEVOTION);
        expect(onChange.mock.calls).toEqual([
            ["devotion", 1],
            ["devotion", 2],
        ]);
        advance(3000);
        expect(onChange).toHaveBeenLastCalledWith("devotion", 0);
        expect(onChange).toHaveBeenCalledTimes(3);
    });

    it("does not report an ignored grant or a restarted (replaced) timer", () => {
        const { clock, advance } = advancingClock();
        const onChange = vi.fn();
        const stacks = new DamageReductionStacks(clock, onChange);
        stacks.grant("devotion", { ...DEVOTION, durationMs: 0 });
        expect(onChange).not.toHaveBeenCalled();
        stacks.grant("devotion", DEVOTION);
        advance(2000);
        stacks.grant("devotion", DEVOTION);
        advance(2000);
        expect(onChange).toHaveBeenCalledTimes(2);
    });
});
