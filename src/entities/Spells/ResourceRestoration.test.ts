// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import BloodFurnace from "./BloodFurnace";
import Invocation from "./Invocation";
import PowerInfusion from "./PowerInfusion";
import type { SpellOptions, SpellLevel } from "@/types/game";

vi.mock("./Spell", () => ({
    default: class {
        constructor(config: object) {
            Object.assign(this, config);
        }
        // No passives equipped in this fixture (Invocation reads Surge live).
        augmentParams(): null {
            return null;
        }
        cleanup(): void {}
    },
}));

type Timer = {
    callback: () => void;
    callbackScope?: unknown;
    repeat?: number;
    remove: ReturnType<typeof vi.fn>;
};
function setup(
    Ability: typeof Invocation | typeof PowerInfusion | typeof BloodFurnace,
    name: string,
    level: SpellLevel
) {
    const timers: Timer[] = [];
    const resource = { name, adjustValue: vi.fn() };
    const scene = {
        time: {
            addEvent: (config: Omit<Timer, "remove">) => {
                const timer = { ...config, remove: vi.fn() };
                timers.push(timer);
                return timer;
            },
        },
        events: { on: vi.fn(), once: vi.fn(), off: vi.fn() },
    };
    const player = {
        resource,
        alive: true,
        health: { getValue: () => 1000, adjustValue: vi.fn() },
        boons: { addEffect: vi.fn(), removeEffect: vi.fn(), contains: () => false },
        hero: { setTint: vi.fn(), clearTint: vi.fn() },
        body: { setMaxVelocity: vi.fn() },
        root: vi.fn(),
        idle: vi.fn(),
    };
    const spell = new Ability({ scene, player, level } as unknown as SpellOptions);
    spell.effect();
    return { spell, timers, resource, player };
}

describe("resource restoration", () => {
    it.each([
        ["rage", 75, 50, 15],
        ["mana", 180, 200, 30],
        ["energy", 40, 40, 15],
    ] as const)("restores the complete L1 %s budget", (name, furnace, invocation, infusion) => {
        for (const [Ability, expected] of [
            [BloodFurnace, furnace],
            [Invocation, invocation],
            [PowerInfusion, infusion],
        ] as const) {
            const { timers, resource } = setup(Ability, name, 1);
            const tick = timers[0];
            for (let i = 0; i <= (tick!.repeat ?? 0); i++) tick!.callback.call(tick!.callbackScope);
            expect(
                resource.adjustValue.mock.calls.reduce((sum, [value]) => sum + value, 0)
            ).toBeCloseTo(expected);
        }
    });
    it.each([2, 3] as const)(
        "applies L%i return scaling independently of passive regen",
        (level) => {
            for (const [Ability, expected] of [
                [BloodFurnace, level === 2 ? 48 : 56],
                [Invocation, level === 2 ? 48 : 56],
                [PowerInfusion, level === 2 ? 20 : 27],
            ] as const) {
                const { timers, resource } = setup(Ability, "energy", level);
                const tick = timers[0];
                for (let i = 0; i <= (tick!.repeat ?? 0); i++)
                    tick!.callback.call(tick!.callbackScope);
                expect(
                    resource.adjustValue.mock.calls.reduce((sum, [value]) => sum + value, 0)
                ).toBeCloseTo(expected);
            }
        }
    );
    it("stops restoration immediately when Invocation is interrupted", () => {
        const { spell, timers } = setup(Invocation, "energy", 1);
        (spell as Invocation).interruptChannel();
        expect(timers[0]!.remove).toHaveBeenCalled();
    });
    it("releases restoration and expiry timers on cleanup", () => {
        for (const Ability of [Invocation, PowerInfusion]) {
            const { spell, timers } = setup(Ability, "rage", 1);
            spell.cleanup();
            expect(timers.every((timer) => timer.remove.mock.calls.length > 0)).toBe(true);
        }
    });
});
