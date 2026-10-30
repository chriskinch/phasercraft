import { describe, expect, it } from "vitest";
import { veilstepStrikeModifiers } from "./veilstepStrike";

describe("Veilstep bane bonuses", () => {
    it.each([
        [0, 10, 1],
        [1, 20, 1.2],
        [2, 30, 1.44],
        [3, 40, 1.728],
    ])("adds crit points and compounds damage for %i banes", (banes, crit, damage) => {
        const result = veilstepStrikeModifiers(10, banes);
        expect(result.critChance).toBe(crit);
        expect(result.damageMultiplier).toBeCloseTo(damage);
    });

    it("makes 100 base damage become 172.8 with three banes before critical damage", () => {
        const result = veilstepStrikeModifiers(10, 3);
        expect(100 * result.damageMultiplier).toBeCloseTo(172.8);
        expect(result.critChance).toBe(40);
    });

    it("caps the final critical chance at certainty", () => {
        expect(veilstepStrikeModifiers(85, 3).critChance).toBe(100);
    });
});
