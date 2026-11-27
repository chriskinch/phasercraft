// @vitest-environment node
import { describe, it, expect } from "vitest";
import {
    costResource,
    reducedCooldown,
    reducedCost,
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
});
