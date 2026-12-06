// @vitest-environment node
import { describe, it, expect } from "vitest";
import enemyTypes from "@config/enemies.json";
import { BASE_SCHOOLS, type SchoolType } from "@/config/classes";
import type { EnemyType } from "@/types/game";
import { BIOMES } from "@/scenes/biomes/biomes";
import { SCROLL_MERGE_COUNT } from "@/types/game";
import {
    OFFER_WEIGHT,
    SEAL_OFFER_SIZE,
    SEAL_OFFER_SIZE_BOSS,
    SEAL_PITY_THRESHOLD,
    SEAL_WILD_CHANCE,
    SEAL_WILD_OWN_WEIGHT,
    nextSealPity,
    offerPool,
    offerWeight,
    ownBaseSchools,
    rollSealSchool,
    sealOffer,
    speciesScrollSchools,
    type OfferContext,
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

const offerCtx = (over: Partial<OfferContext> = {}): OfferContext => ({
    character: "Warrior",
    ascension: null,
    learnedSpells: {},
    scrolls: {},
    ...over,
});

describe("offerPool", () => {
    it("is the school's own spells for a base class", () => {
        expect(offerPool("fire", "Warrior", null).sort()).toEqual(
            ["Consecration", "Enrage", "Fireball", "PowerInfusion", "Retaliation"].sort()
        );
        expect(offerPool("frost", "Occultist", null)).toEqual(["Frostbolt"]);
    });

    it("adds the player's combo-school spells that pair the school", () => {
        const warden = { class: "warden", second: "Ranger" } as const;
        const pool = offerPool("fire", "Warrior", warden);
        expect(pool).toEqual(expect.arrayContaining(["Eruption", "SearingRay"]));
        // A combo school the player lacks never joins.
        expect(pool).not.toContain("Immolate");
        const necro = { class: "necromancer", second: "Occultist" } as const;
        expect(offerPool("frost", "Occultist", necro).sort()).toEqual(
            ["Frostbolt", "RaiseThrall", "Shatter"].sort()
        );
    });
});

describe("offerWeight", () => {
    it("weights unlearned learnable spells highest", () => {
        expect(offerWeight(offerCtx(), "Fireball")).toBe(OFFER_WEIGHT.unlearned);
    });

    it("weights learned spells below max, more when one L1 completes a merge", () => {
        const learned = offerCtx({ learnedSpells: { Fireball: 1 } });
        expect(offerWeight(learned, "Fireball")).toBe(OFFER_WEIGHT.learned);
        const near = offerCtx({
            learnedSpells: { Fireball: 2 },
            scrolls: { Fireball: { 1: SCROLL_MERGE_COUNT - 1 } },
        });
        expect(offerWeight(near, "Fireball")).toBe(OFFER_WEIGHT.learned + OFFER_WEIGHT.nearMerge);
    });

    it("weights maxed and off-class spells low", () => {
        expect(offerWeight(offerCtx({ learnedSpells: { Fireball: 3 } }), "Fireball")).toBe(
            OFFER_WEIGHT.maxed
        );
        expect(offerWeight(offerCtx(), "Heal")).toBe(OFFER_WEIGHT.offClass);
    });
});

describe("sealOffer", () => {
    it("offers `size` distinct spells from the pool", () => {
        for (const roll of [0, 0.3, 0.7, 0.9999]) {
            const offer = sealOffer("fire", offerCtx(), SEAL_OFFER_SIZE, () => roll);
            expect(offer).toHaveLength(SEAL_OFFER_SIZE);
            expect(new Set(offer).size).toBe(SEAL_OFFER_SIZE);
            for (const spell of offer) expect(offerPool("fire", "Warrior", null)).toContain(spell);
        }
    });

    it("offers more to a miniboss seal", () => {
        expect(sealOffer("fire", offerCtx(), SEAL_OFFER_SIZE_BOSS, () => 0.5)).toHaveLength(
            SEAL_OFFER_SIZE_BOSS
        );
    });

    it("offers a pool no bigger than the size whole", () => {
        expect(sealOffer("frost", offerCtx({ character: "Occultist" }), 3)).toEqual(["Frostbolt"]);
    });

    it("draws by weight", () => {
        // Every fire spell maxed but Fireball (unlearned): a roll inside Fireball's
        // share of the weight range draws it, and that share is the largest.
        const pool = offerPool("fire", "Warrior", null);
        const maxed = Object.fromEntries(pool.map((s) => [s, 3])) as OfferContext["learnedSpells"];
        delete maxed.Fireball;
        const ctx = offerCtx({ learnedSpells: maxed });
        const weights = pool.map((spell) => offerWeight(ctx, spell));
        const total = weights.reduce((a, b) => a + b, 0);
        const fireballStart = weights.slice(0, pool.indexOf("Fireball")).reduce((a, b) => a + b, 0);
        const roll = (fireballStart + OFFER_WEIGHT.unlearned / 2) / total;
        expect(sealOffer("fire", ctx, 1, () => roll)).toEqual(["Fireball"]);
        expect(OFFER_WEIGHT.unlearned / total).toBeGreaterThan(0.5);
    });
});
