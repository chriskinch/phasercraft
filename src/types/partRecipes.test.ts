// @vitest-environment node
import { describe, it, expect } from "vitest";
import {
    INITIAL_RECIPES,
    MONSTER_PART_SOURCES,
    MONSTER_PART_TYPES,
    RECIPES,
    type ComponentType,
    type MonsterPartType,
} from "@/types/game";

// Monster-part recipes (#634) and the Blacksmith catalog's rules.
const BAND_TOP: Record<string, number> = { fine: 50, rare: 80, epic: 130 };
const partRecipes = RECIPES.filter((r) =>
    Object.keys(r.materials).some((m) => (MONSTER_PART_TYPES as readonly string[]).includes(m))
);
const parts = (r: (typeof RECIPES)[number]) =>
    (Object.keys(r.materials) as ComponentType[]).filter((m): m is MonsterPartType =>
        (MONSTER_PART_TYPES as readonly string[]).includes(m)
    );

describe("monster-part recipes", () => {
    it("adds six to eight recipes", () => {
        expect(partRecipes.length).toBeGreaterThanOrEqual(6);
        expect(partRecipes.length).toBeLessThanOrEqual(8);
    });

    it.each(MONSTER_PART_TYPES)("uses %s in at least one recipe", (part) => {
        expect(partRecipes.some((r) => part in r.materials)).toBe(true);
    });

    it.each(partRecipes.map((r) => [r.id, r] as const))(
        "%s: at most four materials, stats at the top of its quality band",
        (_id, r) => {
            expect(Object.keys(r.materials).length).toBeLessThanOrEqual(4);
            const total = r.result.stats.reduce((sum, { value }) => sum + value, 0);
            expect(total).toBe(BAND_TOP[r.result.quality]);
        }
    );

    it.each(partRecipes.map((r) => [r.id, r] as const))(
        "%s: quality follows its highest-tier part",
        (_id, r) => {
            const tier = Math.max(...parts(r).map((p) => MONSTER_PART_SOURCES[p].tier));
            const quality = tier <= 2 ? "fine" : tier === 3 ? "rare" : "epic";
            expect(r.result.quality).toBe(quality);
        }
    );

    it("keeps them out of the starter recipes", () => {
        for (const r of partRecipes) expect(INITIAL_RECIPES).not.toContain(r.id);
    });

    it("gives every recipe a unique id", () => {
        const ids = RECIPES.map((r) => r.id);
        expect(new Set(ids).size).toBe(ids.length);
    });
});
