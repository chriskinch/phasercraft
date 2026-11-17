// @vitest-environment node
import { describe, expect, it } from "vitest";
import { veilstepStrikeModifiers } from "./veilstepStrike";

describe("Veilstep bane bonuses", () => {
    it.each([
        [0, 10, 1.5],
        [1, 20, 2.25],
        [2, 30, 3.375],
        [3, 40, 5.0625],
    ])("adds crit points and compounds damage for %i banes", (banes, crit, damage) => {
        const result = veilstepStrikeModifiers(10, banes);
        expect(result.critChance).toBe(crit);
        expect(result.damageMultiplier).toBeCloseTo(damage);
    });

    it("makes 100 attack power become 506.25 with three banes before critical damage", () => {
        const result = veilstepStrikeModifiers(10, 3);
        expect(100 * result.damageMultiplier).toBeCloseTo(506.25);
        expect(result.critChance).toBe(40);
    });

    it("caps the final critical chance at certainty", () => {
        expect(veilstepStrikeModifiers(85, 3).critChance).toBe(100);
    });
});
