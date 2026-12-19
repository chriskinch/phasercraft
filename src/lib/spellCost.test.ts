// @vitest-environment node
import { describe, it, expect } from "vitest";
import {
    costResource,
    reducedCooldown,
    reducedCost,
    reducedHealthCost,
    schoolCostMods,
    spellCooldownFor,
    spellCostFor,
} from "./spellCost";

describe("costResource", () => {
    it.each([
        ["Rage", "rage"],
        ["Mana", "mana"],
        ["Energy", "energy"],
        ["rage", "rage"],
    ])("maps stored %s to the %s cost key", (stored, key) => {
        expect(costResource(stored)).toBe(key);
    });

    it("falls back to mana when unknown or missing", () => {
        expect(costResource(undefined)).toBe("mana");
        expect(costResource("Focus")).toBe("mana");
    });
});

// Passives S3 (docs/specs/passives.md → Data model): the cost / cooldown seam.
describe("reducedCost", () => {
    it("takes the whole-percent reduction off, rounded down to a whole point", () => {
        expect(reducedCost(50, 0)).toBe(50);
        expect(reducedCost(50)).toBe(50);
        expect(reducedCost(30, 5)).toBe(28); // 28.5
        expect(reducedCost(80, 10)).toBe(72);
    });

    it("never goes negative, with no cap on the reduction", () => {
        expect(reducedCost(50, 100)).toBe(0);
        expect(reducedCost(50, 250)).toBe(0);
        expect(reducedCost(0, 5)).toBe(0);
    });
});

// Hunger (#917): the one health-cost cut, by its school's bonus.
describe("reducedHealthCost", () => {
    it("takes the school's health-cost reduction off, unrounded", () => {
        expect(reducedHealthCost(18)).toBe(18);
        expect(reducedHealthCost(18, { healthCostReductionPct: 0 })).toBe(18);
        expect(reducedHealthCost(18, { healthCostReductionPct: 25 })).toBe(13.5);
        expect(reducedHealthCost(21.6, { healthCostReductionPct: 25 })).toBeCloseTo(16.2);
    });

    it("never goes negative", () => {
        expect(reducedHealthCost(18, { healthCostReductionPct: 100 })).toBe(0);
        expect(reducedHealthCost(18, { healthCostReductionPct: 250 })).toBe(0);
    });

    it("ignores the mana / rage / energy cost reduction", () => {
        expect(reducedHealthCost(18, { costReductionPct: 50 } as never)).toBe(18);
    });
});

describe("reducedCooldown", () => {
    it("takes the whole-percent reduction off, unrounded", () => {
        expect(reducedCooldown(30, 0)).toBe(30);
        expect(reducedCooldown(30, 6)).toBeCloseTo(28.2);
        expect(reducedCooldown(2, 6)).toBeCloseTo(1.88);
    });

    it("is never negative", () => {
        expect(reducedCooldown(30, 100)).toBe(0);
        expect(reducedCooldown(30, 150)).toBe(0);
        expect(reducedCooldown(0, 6)).toBe(0);
    });
});

describe("spellCostFor / spellCooldownFor", () => {
    const def = { cost: { rage: 30, mana: 80, energy: 40 }, cooldown: 30, energyCooldown: 10 };

    it("charges the resource's cost, any case, less the cost reduction", () => {
        expect(spellCostFor(def, "Mana")).toBe(80);
        expect(spellCostFor(def, "rage", { cost_reduction: 5 })).toBe(28);
        expect(spellCostFor(def, "energy", { cost_reduction: 5 })).toBe(38);
    });

    it("cools down per resource (energyCooldown for energy), less the cooldown reduction", () => {
        expect(spellCooldownFor(def, "mana")).toBe(30);
        expect(spellCooldownFor(def, "mana", { cooldown_reduction: 6 })).toBeCloseTo(28.2);
        expect(spellCooldownFor(def, "Energy", { cooldown_reduction: 6 })).toBeCloseTo(9.4);
        const noEnergyCooldown = { ...def, energyCooldown: 0 };
        expect(spellCooldownFor(noEnergyCooldown, "energy", { cooldown_reduction: 6 })).toBe(0);
    });

    it("adds cooldown_add_sec to the base before the % cut (Cyclone)", () => {
        expect(spellCooldownFor(def, "mana", { cooldown_add_sec: 1 })).toBe(31);
        expect(
            spellCooldownFor(def, "mana", { cooldown_add_sec: 1, cooldown_reduction: 10 })
        ).toBeCloseTo(27.9);
        const noEnergyCooldown = { ...def, energyCooldown: 0 };
        expect(spellCooldownFor(noEnergyCooldown, "energy", { cooldown_add_sec: 1 })).toBe(1);
    });
});

// Resonance (#907): a school's cost reduction joins the passives' one.
describe("schoolCostMods", () => {
    it("adds the school's cost reduction to the passives' cost_reduction", () => {
        expect(schoolCostMods({}, { costReductionPct: 15 })).toEqual({ cost_reduction: 15 });
        expect(
            schoolCostMods({ cost_reduction: 5, cooldown_reduction: 6 }, { costReductionPct: 15 })
        ).toEqual({ cost_reduction: 20, cooldown_reduction: 6 });
    });

    it("leaves the mods alone with no school cost reduction", () => {
        const mods = { cost_reduction: 5 };
        expect(schoolCostMods(mods, {})).toBe(mods);
        expect(schoolCostMods(mods, { costReductionPct: 0 })).toBe(mods);
    });

    it("prices one reduction, rounded down once", () => {
        // 50 mana less 5% + 15%: 40, not floor(floor(47.5) × 0.85) = 39.
        const def = { cost: { rage: 30, mana: 50, energy: 40 } };
        const mods = schoolCostMods({ cost_reduction: 5 }, { costReductionPct: 15 });
        expect(spellCostFor(def, "mana", mods)).toBe(40);
        expect(spellCostFor(def, "Rage", mods)).toBe(24);
    });
});
