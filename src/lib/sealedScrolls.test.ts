// @vitest-environment node
import { describe, it, expect } from "vitest";
import enemyTypes from "@config/enemies.json";
import { BASE_SCHOOLS, type SchoolType } from "@/config/classes";
import type { EnemyType } from "@/types/game";
import { BIOMES } from "@/scenes/biomes/biomes";
import {
    SEAL_PITY_THRESHOLD,
    SEAL_WILD_CHANCE,
    SEAL_WILD_OWN_WEIGHT,
    nextSealPity,
    ownBaseSchools,
    rollSealSchool,
    speciesScrollSchools,
    type SealRollContext,
} from "./sealedScrolls";

const SPECIES = Object.keys(enemyTypes) as EnemyType[];

// A fixed sequence of rolls, then 0.
const rolls =
    (...values: number[]) =>
    (): number =>
        values.shift() ?? 0;

const ctx = (over: Partial<SealRollContext> = {}): SealRollContext => ({
    speciesSchools: ["dark", "frost"],
    character: "Warrior",
    ascension: null,
    pity: 0,
    boss: false,
    ...over,
});

// How often each base school fills a biome's species slots.
const slotCounts = (enemies: readonly EnemyType[]): Record<SchoolType, number> => {
    const counts = Object.fromEntries(BASE_SCHOOLS.map((s) => [s, 0])) as Record<
        SchoolType,
        number
    >;
    for (const species of enemies) {
        for (const school of speciesScrollSchools(species)) counts[school]++;
    }
    return counts;
};

describe("species scroll schools", () => {
    it.each(SPECIES)("%s has 1–2 distinct base schools", (species) => {
        const schools = speciesScrollSchools(species);
        expect(schools.length).toBeGreaterThanOrEqual(1);
        expect(schools.length).toBeLessThanOrEqual(2);
        expect(new Set(schools).size).toBe(schools.length);
        for (const school of schools) expect(BASE_SCHOOLS).toContain(school);
    });

    it("gives every forest species 2 schools, each base school exactly 3 times", () => {
        for (const species of BIOMES.forest.enemies) {
            expect(speciesScrollSchools(species)).toHaveLength(2);
        }
        expect(Object.values(slotCounts(BIOMES.forest.enemies))).toEqual(BASE_SCHOOLS.map(() => 3));
    });

    it("keeps the desert free of frost and the tundra free of fire", () => {
        expect(slotCounts(BIOMES.desert.enemies).frost).toBe(0);
        expect(slotCounts(BIOMES.tundra.enemies).fire).toBe(0);
    });
});

describe("ownBaseSchools", () => {
    it("lists a base class's schools in BASE_SCHOOLS order", () => {
        expect(ownBaseSchools("Occultist", null)).toEqual(["frost", "dark"]);
        expect(ownBaseSchools("Warrior", null)).toEqual(["arcane", "fire"]);
    });

    it("includes both classes' base schools once ascended", () => {
        expect(ownBaseSchools("Warrior", { class: "death knight", second: "Occultist" })).toEqual([
            "arcane",
            "fire",
            "frost",
            "dark",
        ]);
    });

    it("is empty without a character", () => {
        expect(ownBaseSchools(null, null)).toEqual([]);
    });
});

describe("rollSealSchool", () => {
    it("picks evenly from the species' schools outside the wild roll", () => {
        expect(rollSealSchool(ctx(), rolls(SEAL_WILD_CHANCE, 0))).toBe("dark");
        expect(rollSealSchool(ctx(), rolls(SEAL_WILD_CHANCE, 0.99))).toBe("frost");
    });

    it("rolls any base school on the wild roll, own schools weighted up", () => {
        // Warrior: arcane, fire weigh SEAL_WILD_OWN_WEIGHT; light, frost, earth, dark weigh 1.
        const total = 2 * SEAL_WILD_OWN_WEIGHT + 4;
        const at = (fraction: number) => rollSealSchool(ctx(), rolls(0, fraction));
        expect(at(0)).toBe("arcane");
        expect(at((SEAL_WILD_OWN_WEIGHT + 0.5) / total)).toBe("fire");
        expect(at((2 * SEAL_WILD_OWN_WEIGHT + 0.5) / total)).toBe("light");
        expect(at(0.9999)).toBe("dark");
    });

    it("can roll a school the species doesn't have on the wild roll", () => {
        expect(rollSealSchool(ctx({ speciesSchools: ["dark"] }), rolls(0, 0))).toBe("arcane");
    });

    it("gives a boss one of the player's schools, the species' own first", () => {
        const boss = ctx({ boss: true, speciesSchools: ["fire", "dark"] });
        expect(rollSealSchool(boss, rolls(0.99))).toBe("fire");
        const offClass = ctx({ boss: true, speciesSchools: ["dark", "frost"] });
        expect(rollSealSchool(offClass, rolls(0))).toBe("arcane");
        expect(rollSealSchool(offClass, rolls(0.99))).toBe("fire");
    });

    it("gives one of the player's schools once pity is full", () => {
        const full = ctx({ pity: SEAL_PITY_THRESHOLD });
        for (const roll of [0, 0.5, 0.99]) {
            expect(["arcane", "fire"]).toContain(rollSealSchool(full, rolls(roll, roll)));
        }
        // One short of full rolls as normal.
        expect(
            rollSealSchool(ctx({ pity: SEAL_PITY_THRESHOLD - 1 }), rolls(SEAL_WILD_CHANCE, 0))
        ).toBe("dark");
    });

    it("rolls without a class bias when there is no character", () => {
        const none = ctx({ character: null, boss: true });
        expect(rollSealSchool(none, rolls(SEAL_WILD_CHANCE, 0))).toBe("dark");
    });
});

describe("nextSealPity", () => {
    it("resets on one of the player's schools", () => {
        expect(nextSealPity(3, "fire", "Warrior", null)).toBe(0);
    });

    it("adds one on any other school", () => {
        expect(nextSealPity(3, "dark", "Warrior", null)).toBe(4);
    });

    it("counts an ascended character's second class's schools as their own", () => {
        expect(
            nextSealPity(2, "dark", "Warrior", { class: "death knight", second: "Occultist" })
        ).toBe(0);
    });
});
