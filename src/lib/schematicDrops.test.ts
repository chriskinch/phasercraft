// @vitest-environment node
import { describe, it, expect } from "vitest";
import { INITIAL_RECIPES, RECIPES } from "@/types/game";
import { SCHEMATIC_QUALITY_WEIGHTS, rollSchematic, schematicWeight } from "./schematicDrops";

const recipe = (id: string) => RECIPES.find((r) => r.id === id)!;
const ALL = RECIPES.map((r) => r.id);

describe("schematic drops", () => {
    it("gives every recipe's quality a weight, so each can be learnt", () => {
        for (const r of RECIPES) {
            expect(Object.keys(SCHEMATIC_QUALITY_WEIGHTS)).toContain(r.result.quality);
            for (let tier = 1; tier <= 6; tier++)
                expect(schematicWeight(r, tier)).toBeGreaterThan(0);
        }
    });

    it("leans fine at low tiers and epic at high tiers; rare is steady", () => {
        const fine = recipe("spore-cap-hood");
        const rare = recipe("frostfang-blade");
        const epic = recipe("hexbone-staff");
        expect([1, 6].map((t) => schematicWeight(fine, t))).toEqual([6, 1]);
        expect([1, 6].map((t) => schematicWeight(rare, t))).toEqual([3, 3]);
        expect([1, 6].map((t) => schematicWeight(epic, t))).toEqual([1, 6]);
    });

    it("clamps a tier outside 1–6 to the nearest end", () => {
        const epic = recipe("hexbone-staff");
        expect(schematicWeight(epic, 0)).toBe(schematicWeight(epic, 1));
        expect(schematicWeight(epic, 9)).toBe(schematicWeight(epic, 6));
    });

    it("never rolls a recipe already known", () => {
        for (let i = 0; i < 50; i++) {
            const id = rollSchematic(INITIAL_RECIPES, 3, i / 50);
            expect(id).toBeDefined();
            expect(INITIAL_RECIPES).not.toContain(id);
        }
    });

    it("returns undefined when every recipe is known", () => {
        expect(rollSchematic(ALL, 3, 0.5)).toBeUndefined();
    });

    it("rolls the only unlearnt recipe across the whole range", () => {
        const known = ALL.filter((id) => id !== "trollhide-cuirass");
        expect(rollSchematic(known, 1, 0)).toBe("trollhide-cuirass");
        expect(rollSchematic(known, 1, 0.999999)).toBe("trollhide-cuirass");
    });

    it("splits the range by weight", () => {
        // Unlearnt: one fine (weight 6 at T1) then one epic (weight 1 at T1).
        const known = ALL.filter((id) => id !== "spore-cap-hood" && id !== "hexbone-staff");
        expect(rollSchematic(known, 1, 0)).toBe("spore-cap-hood");
        expect(rollSchematic(known, 1, 5.9 / 7)).toBe("spore-cap-hood");
        expect(rollSchematic(known, 1, 6.1 / 7)).toBe("hexbone-staff");
    });
});
