// @vitest-environment node
import { describe, it, expect } from "vitest";
import { costResource } from "./spellCost";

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
