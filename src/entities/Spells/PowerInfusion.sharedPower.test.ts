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
        health: {
            adjustValue: ReturnType<typeof vi.fn>;
            getValue: () => number;
            stats: { max: number };
        };
    };
    effect(): void;
    clearEffect(): void;
    refreshDuration(): void;
    cleanup(): void;
}

function make(minions: ReturnType<typeof fakeMinion>[]) {
    const spell = Object.create(PowerInfusion.prototype) as PowerInfusionUnderTest;
    spell.duration = 12;
    // The real live (Overcharge-aware) value map the spell builds in applyLevel.
    spell.value = (spell as unknown as { overchargeValue(v: unknown): unknown }).overchargeValue(
        SPELL_VALUES.PowerInfusion.modifiers
    );
    spell.scene = {
        time: { addEvent: vi.fn(() => ({ remove: vi.fn(), reset: vi.fn(), callback: vi.fn() })) },
        allies: { query: () => minions },
    };
    spell.player = {
        boons: { addEffect: vi.fn(), contains: () => false },
        hero: { setTint: vi.fn(), clearTint: vi.fn() },
        resource: { name: "mana", adjustValue: vi.fn() },
        health: { getValue: () => 1000, stats: { max: 1000 }, adjustValue: vi.fn() },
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

    it("stacks with Overcharge: minions get the +50% boosted values and no HP drain", () => {
        augments.active = ["sharedPower", "overcharge"];
        const { bonusPct } = AUGMENT_PARAMS.overcharge;
        const minion = fakeMinion();
        const spell = make([minion]);
        spell.effect();
        const stats = minion.applyBoon.mock.calls[0]![2];
        const boost = 1 + bonusPct / 100;
        expect(stats.attack_power(100)).toBeCloseTo(20 * boost);
        expect(stats.speed(100)).toBeCloseTo(10 * boost);
        expect(stats.critical_chance).toBeCloseTo(10 * boost);

        // The drain is the player's alone: its timer ticks only the player's health.
        const tick = spell.scene.time.addEvent.mock.calls
            .map(([config]) => config as { delay: number; callback: () => void })
            .filter((config) => config.delay === 1000)
            .at(-1)!; // the drain, scheduled after the resource restoration
        tick.callback();
        expect(spell.player.health.adjustValue).toHaveBeenCalledTimes(1);
        expect(minion.applyBoon).toHaveBeenCalledTimes(1);
        expect(minion.removeBoon).not.toHaveBeenCalled();
    });

    it("releases the drain timer and the share on clearEffect, recast and cleanup", () => {
        augments.active = ["sharedPower", "overcharge"];
        const minion = fakeMinion();
        const spell = make([minion]);
        // Every 1 s timer: per cast the resource restoration, then the drain.
        const drains = () =>
            spell.scene.time.addEvent.mock.results
                .filter((_, i) => spell.scene.time.addEvent.mock.calls[i]![0].delay === 1000)
                .filter((_, i) => i % 2 === 1);
        spell.effect();
        const first = drains()[0]!.value as { remove: ReturnType<typeof vi.fn> };
        spell.clearEffect();
        expect(first.remove).toHaveBeenCalledTimes(1);
        expect(minion.removeBoon).toHaveBeenCalledTimes(1);

        spell.effect();
        spell.effect(); // recast: the old drain and share go before the new ones
        const second = drains()[1]!.value as { remove: ReturnType<typeof vi.fn> };
        expect(second.remove).toHaveBeenCalledTimes(1);
        expect(minion.removeBoon).toHaveBeenCalledTimes(2);

        const third = drains()[2]!.value as { remove: ReturnType<typeof vi.fn> };
        const proto = Object.getPrototypeOf(PowerInfusion.prototype) as { cleanup(): void };
        vi.spyOn(proto, "cleanup").mockImplementation(() => {});
        spell.cleanup();
        spell.cleanup();
        expect(third.remove).toHaveBeenCalledTimes(1);
        expect(minion.removeBoon).toHaveBeenCalledTimes(3);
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
