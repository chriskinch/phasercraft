import { describe, expect, it } from "vitest";
import { sealKey, sealName, sealStacks } from "./sealStatus";

describe("sealStacks", () => {
    it("lists held seals, the character's schools first", () => {
        // Mage: fire, frost, arcane, earth.
        const stacks = sealStacks({ dark: 1, fire: 2, light: 3, arcane: 1 }, "Mage", null);
        expect(stacks.map((s) => [s.school, s.count, s.own])).toEqual([
            ["arcane", 1, true],
            ["fire", 2, true],
            ["light", 3, false],
            ["dark", 1, false],
        ]);
        expect(stacks[0]!.key).toBe(sealKey("arcane"));
    });

    it("skips empty and unknown entries", () => {
        expect(sealStacks({ fire: 0 }, "Mage", null)).toEqual([]);
        expect(sealStacks({ ["void" as "fire"]: 2 }, "Mage", null)).toEqual([]);
    });
});

describe("sealName", () => {
    it("names the school", () => {
        expect(sealName("frost")).toBe("Sealed Frost Scroll");
    });
});
