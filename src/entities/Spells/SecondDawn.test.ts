vi.mock("./SecondDawnVfx", () => ({
    default: class {
        cleanup() {}
        trigger() {}
    },
}));
import { describe, it, expect, vi } from "vitest";
vi.mock("./Boon", () => ({
    default: class {
        cleanup() {}
    },
}));
import SecondDawn from "./SecondDawn";

function setup() {
    let intercept: (() => void) | undefined;
    let present = false;
    const release = vi.fn(() => {
        intercept = undefined;
    });
    const timer = { remove: vi.fn() };
    const health = {
        stats: { max: 1000, value: 1 },
        registerLethalInterceptor: (callback: () => void) => {
            intercept = callback;
            return release;
        },
        adjustValue: vi.fn(),
    };
    const boons = {
        timers: {} as Record<string, typeof timer>,
        addEffect: vi.fn(() => {
            present = true;
        }),
        contains: () => present,
        removeEffect: vi.fn(() => {
            present = false;
        }),
        refreshActive: vi.fn(() => {
            expect(present).toBe(false);
        }),
    };
    const spell = Object.assign(Object.create(SecondDawn.prototype) as SecondDawn, {
        name: "seconddawn",
        spellType: "SecondDawn",
        level: 1,
        player: { health, boons },
        scene: {
            time: { delayedCall: vi.fn(() => timer) },
            events: { once: vi.fn(), off: vi.fn() },
        },
    });
    spell.applyLevel();
    return { spell, health, boons, release, timer, trigger: () => intercept?.() };
}

describe("Second Dawn", () => {
    it.each([
        [1, 10, 0.3],
        [2, 13.5, 0.405],
        [3, 18, 0.54],
    ])("scales duration and healing at L%s", (level, duration, heal) => {
        const { spell } = setup();
        spell.level = level as 1 | 2 | 3;
        spell.applyLevel();
        expect(spell.duration).toBeCloseTo(duration);
        expect(spell.healPct).toBeCloseTo(heal);
    });
    it("arms without healing, consumes before refresh, then heals maximum-health share once", () => {
        const { spell, health, boons, release, trigger } = setup();
        spell.effect();
        expect(health.adjustValue).not.toHaveBeenCalled();
        expect(boons.refreshActive).not.toHaveBeenCalled();
        trigger();
        trigger();
        expect(release).toHaveBeenCalledOnce();
        expect(boons.refreshActive).toHaveBeenCalledOnce();
        expect(health.adjustValue).toHaveBeenCalledExactlyOnceWith(300, "heal", false);
    });
    it("replaces protection on recast and releases it on expiry and repeated cleanup", () => {
        const { spell, health, boons, release, timer, trigger } = setup();
        spell.effect();
        spell.effect();
        expect(release).toHaveBeenCalledOnce();
        spell.endEffect();
        spell.cleanup();
        spell.cleanup();
        trigger();
        expect(health.adjustValue).not.toHaveBeenCalled();
        expect(boons.contains()).toBe(false);
        expect(timer.remove).toHaveBeenCalled();
        expect(release).toHaveBeenCalledTimes(2);
    });
});
