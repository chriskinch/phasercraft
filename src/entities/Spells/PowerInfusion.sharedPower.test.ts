import { describe, it, expect, vi } from "vitest";
import PowerInfusion from "./PowerInfusion";
import { SPELL_VALUES } from "@/lib/spellValues";
import { AUGMENT_PARAMS, sharedPowerModifiers } from "@/lib/augments";

// The player's active augments, read live by the spell; tests set them per case.
const augments = vi.hoisted(() => ({ active: [] as string[] }));
vi.mock("@helpers/playerAugments", () => ({ playerAugments: () => augments.active }));
vi.mock("@/lib/resourceRestoration", () => ({ resourceRestorationTick: () => vi.fn() }));

const fakeMinion = () => ({
    applyBoon: vi.fn(),
    removeBoon: vi.fn(),
    refreshBoon: vi.fn(),
});

interface PowerInfusionUnderTest {
    duration: number;
    value: unknown;
    scene: {
        time: { addEvent: ReturnType<typeof vi.fn> };
        allies?: { query: () => ReturnType<typeof fakeMinion>[] };
    };
    player: {
        boons: { addEffect: ReturnType<typeof vi.fn>; contains: () => boolean };
        hero: { setTint: ReturnType<typeof vi.fn>; clearTint: ReturnType<typeof vi.fn> };
        resource: { name: string; adjustValue: ReturnType<typeof vi.fn> };
    };
    effect(): void;
    clearEffect(): void;
    refreshDuration(): void;
    cleanup(): void;
}

function make(minions: ReturnType<typeof fakeMinion>[]) {
    const spell = Object.create(PowerInfusion.prototype) as PowerInfusionUnderTest;
    spell.duration = 12;
    spell.value = SPELL_VALUES.PowerInfusion.modifiers;
    spell.scene = {
        time: { addEvent: vi.fn(() => ({ remove: vi.fn(), reset: vi.fn() })) },
        allies: { query: () => minions },
    };
    spell.player = {
        boons: { addEffect: vi.fn(), contains: () => false },
        hero: { setTint: vi.fn(), clearTint: vi.fn() },
        resource: { name: "mana", adjustValue: vi.fn() },
    };
    return spell;
}

describe("PowerInfusion Shared Power", () => {
    it("gives every living minion the same bonuses for the same duration", () => {
        augments.active = ["sharedPower"];
        const minions = [fakeMinion(), fakeMinion()];
        const spell = make(minions);
        spell.effect();
        for (const minion of minions) {
            expect(minion.applyBoon).toHaveBeenCalledTimes(1);
            const [source, ms, stats] = minion.applyBoon.mock.calls[0]!;
            expect(source).toBe(spell);
            expect(ms).toBe(12000);
            expect(stats.attack_power(100)).toBeCloseTo(20);
            expect(stats.speed(100)).toBeCloseTo(10);
            expect(stats.critical_chance).toBe(10);
        }
    });

    it("does nothing without the augment (or with another one)", () => {
        for (const active of [[], ["overcharge"]]) {
            augments.active = active;
            const minion = fakeMinion();
            const spell = make([minion]);
            spell.effect();
            expect(minion.applyBoon).not.toHaveBeenCalled();
        }
    });

    it("stacks with Overcharge: the player's boosted value is what minions share", () => {
        augments.active = ["sharedPower", "overcharge"];
        const minion = fakeMinion();
        const spell = make([minion]);
        spell.value = { speed: (bs: number) => bs * 0.15, critical_chance: 15 };
        spell.effect();
        const stats = minion.applyBoon.mock.calls[0]![2];
        expect(stats.speed(100)).toBeCloseTo(15);
        expect(stats.critical_chance).toBe(15);
    });

    it("skips minions summoned after the cast", () => {
        augments.active = ["sharedPower"];
        const minions = [fakeMinion()];
        const spell = make(minions);
        spell.effect();
        const late = fakeMinion();
        minions.push(late);
        expect(late.applyBoon).not.toHaveBeenCalled();
    });

    it("removes the share when it ends, on recast and on cleanup, idempotently", () => {
        augments.active = ["sharedPower"];
        const minion = fakeMinion();
        const spell = make([minion]);
        spell.effect();
        spell.clearEffect();
        spell.clearEffect();
        expect(minion.removeBoon).toHaveBeenCalledTimes(1);

        spell.effect();
        spell.effect(); // recast: released, then reapplied
        expect(minion.removeBoon).toHaveBeenCalledTimes(2);
        spell.refreshDuration();
        expect(minion.refreshBoon).toHaveBeenCalledWith(spell);
        const proto = Object.getPrototypeOf(PowerInfusion.prototype) as { cleanup(): void };
        vi.spyOn(proto, "cleanup").mockImplementation(() => {});
        spell.cleanup();
        spell.cleanup();
        expect(minion.removeBoon).toHaveBeenCalledTimes(3);
    });

    it("sharedPowerModifiers scales by the param and is null when inactive", () => {
        expect(sharedPowerModifiers([], { speed: 1 })).toBeNull();
        const out = sharedPowerModifiers(["sharedPower"], { critical_chance: 10 })!;
        expect(out.critical_chance).toBe((10 * AUGMENT_PARAMS.sharedPower.minionBonusPct) / 100);
    });
});
