// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import Frostbolt, { FROSTBOLT_TINT } from "./Frostbolt";
import type Enemy from "@entities/Enemy/Enemy";
import type { SpellOptions } from "@/types/game";
import { hittable } from "@entities/Enemy/hittable.testutil";

vi.mock("./Spell", () => ({
    default: class {
        constructor(config: Record<string, unknown>) {
            Object.assign(this, config);
        }
        setValue() {
            return { amount: 20, crit: false };
        }
        augmentParams() {
            return null;
        }
        cleanup() {}
    },
}));

function fixture() {
    const timers: { callback: () => void; remove: ReturnType<typeof vi.fn> }[] = [];
    const scene = {
        time: {
            addEvent: (config: { callback: () => void }) => {
                const timer = { ...config, remove: vi.fn() };
                timers.push(timer);
                return timer;
            },
        },
    };
    const spell = new Frostbolt({ scene } as unknown as SpellOptions);
    const enemy = () =>
        ({
            alive: true,
            ...hittable(),
            effects: { apply: vi.fn(), has: vi.fn(() => false) },
            monster: {
                setTint: vi.fn(),
                clearTint: vi.fn(),
                tintTopLeft: FROSTBOLT_TINT,
                tintTopRight: FROSTBOLT_TINT,
                tintBottomLeft: FROSTBOLT_TINT,
                tintBottomRight: FROSTBOLT_TINT,
            },
        }) as unknown as Enemy;
    return { spell, timers, enemy };
}

describe("Frostbolt slow consumption visuals", () => {
    it("cancels all refresh tint timers for the consumed target only", () => {
        const { spell, timers, enemy } = fixture();
        const a = enemy();
        const b = enemy();
        spell.effect(a);
        spell.effect(b);
        spell.effect(a);
        spell.onSlowConsumed(a);
        spell.onSlowConsumed(a);
        expect(timers.map((timer) => timer.remove.mock.calls.length)).toEqual([1, 0, 1]);
        expect(a.monster.clearTint).toHaveBeenCalledTimes(1);
        expect(b.monster.clearTint).not.toHaveBeenCalled();
        spell.cleanup();
        spell.cleanup();
        expect(timers.map((timer) => timer.remove.mock.calls.length)).toEqual([1, 1, 1]);
    });

    it("preserves a replacement tint and skips dead targets", () => {
        const { spell, timers, enemy } = fixture();
        const target = enemy();
        spell.effect(target);
        target.monster.tintTopLeft = 0xff0000;
        spell.onSlowConsumed(target);
        expect(target.monster.clearTint).not.toHaveBeenCalled();
        expect(timers[0]!.remove).toHaveBeenCalledOnce();
        target.alive = false;
        spell.onSlowConsumed(target);
        expect(target.monster.clearTint).not.toHaveBeenCalled();
    });

    it("releases completed timer references before cleanup", () => {
        const { spell, timers, enemy } = fixture();
        spell.effect(enemy());
        timers[0]!.callback();
        spell.cleanup();
        expect(timers[0]!.remove).not.toHaveBeenCalled();
    });
});
