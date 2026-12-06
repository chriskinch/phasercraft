// @vitest-environment node
import { describe, expect, it } from "vitest";
import { BIOMES } from "@scenes/biomes/biomes";
import { BASE_SCHOOLS, type SchoolType } from "@/config/classes";
import { rollSealSchool, sealOffer, type OfferContext } from "@/lib/sealedScrolls";
import { mulberry32 } from "@/perf/rng";
import type { EnemyType } from "@/types/game";
import {
    CURRENT_RULES,
    TWO_SCHOOL_CLASSES,
    longestRun,
    oneSwapTables,
    ownSealChance,
    pickFromOffer,
    simulateRun,
    speciesShares,
    variantRollSealSchool,
    variantSealOffer,
    wildOwnChance,
    type SchoolTable,
} from "./sealSim";

describe("speciesShares", () => {
    it("sums to 1 and favours the weakest near the start", () => {
        const shares = speciesShares(BIOMES.forest.enemies, 0);
        expect(shares.reduce((s, x) => s + x.share, 0)).toBeCloseTo(1);
        const of = (id: EnemyType) => shares.find((s) => s.species === id)!.share;
        expect(of("imp")).toBeGreaterThan(of("fungiant"));
    });
});

describe("ownSealChance", () => {
    it("a wild seal favours own schools by the wild weight", () => {
        // Two own schools ×3 against four others ×1.
        expect(wildOwnChance(2)).toBeCloseTo(6 / 10);
    });

    it("mixes the species roll and the wild roll", () => {
        const shares = [{ species: "orc" as EnemyType, share: 1 }];
        const fire = (): readonly SchoolType[] => ["fire"];
        // 80% species (fire: own) + 20% wild × 0.6.
        expect(ownSealChance(shares, ["arcane", "fire"], CURRENT_RULES, fire)).toBeCloseTo(0.92);
        expect(ownSealChance(shares, ["frost", "dark"], CURRENT_RULES, fire)).toBeCloseTo(0.12);
    });

    it("agrees with the real roll over many seals", () => {
        const rng = mulberry32(7);
        const own: SchoolType[] = ["frost", "dark"];
        const schools: SchoolType[] = ["dark", "light"];
        let hits = 0;
        const n = 20000;
        for (let i = 0; i < n; i++) {
            const s = rollSealSchool(
                {
                    speciesSchools: schools,
                    character: "Occultist",
                    ascension: null,
                    pity: 0,
                    boss: false,
                },
                rng
            );
            if (own.includes(s)) hits++;
        }
        const exact = ownSealChance(
            [{ species: "ghoul", share: 1 }],
            own,
            CURRENT_RULES,
            () => schools
        );
        expect(hits / n).toBeCloseTo(exact, 2);
    });
});

describe("variant rolls", () => {
    it("match the real rollSealSchool at the current rules", () => {
        const a = mulberry32(3);
        const b = mulberry32(3);
        for (let i = 0; i < 500; i++) {
            const ctx = {
                speciesSchools: [BASE_SCHOOLS[i % 6]!, BASE_SCHOOLS[(i + 2) % 6]!],
                character: "Warrior" as const,
                ascension: null,
                pity: i % 6,
                boss: i % 7 === 0,
            };
            expect(variantRollSealSchool(CURRENT_RULES, ctx, a)).toBe(rollSealSchool(ctx, b));
        }
    });

    it("match the real sealOffer at the current rules", () => {
        const ctx: OfferContext = {
            character: "Warrior",
            ascension: null,
            learnedSpells: { Whirlwind: 1, Charge: 3 },
            scrolls: { Whirlwind: { 1: 2 } },
        };
        const a = mulberry32(9);
        const b = mulberry32(9);
        for (let i = 0; i < 200; i++) {
            expect(variantSealOffer(CURRENT_RULES, "arcane", ctx, 3, a)).toEqual(
                sealOffer("arcane", ctx, 3, b)
            );
        }
    });
});

describe("longestRun", () => {
    it("counts the longest run of true", () => {
        expect(longestRun([])).toBe(0);
        expect(longestRun([true, false, true, true, false])).toBe(2);
    });
});

describe("pickFromOffer", () => {
    const ctx: OfferContext = {
        character: "Warrior",
        ascension: null,
        learnedSpells: { Whirlwind: 1, Charge: 1 },
        scrolls: { Charge: { 1: 2 } },
    };

    it("takes the target first, then an unlearned spell, then the closest merge", () => {
        expect(pickFromOffer(["Charge", "Whirlwind"], ctx, "Whirlwind")).toBe("Whirlwind");
        expect(pickFromOffer(["Whirlwind", "Focus"], ctx, null)).toBe("Focus");
        expect(pickFromOffer(["Whirlwind", "Charge"], ctx, null)).toBe("Charge");
    });
});

describe("oneSwapTables", () => {
    it("keeps each school's slot count and two distinct schools per species", () => {
        const table: SchoolTable = { imp: ["fire", "arcane"], boar: ["earth", "fire"] };
        const swaps = oneSwapTables(table);
        // Only arcane ↔ earth is legal (fire is in both).
        expect(swaps.map((s) => s.swap)).toEqual(["imp arcane↔earth boar"]);
        expect(swaps[0]!.table).toEqual({ imp: ["fire", "earth"], boar: ["arcane", "fire"] });
    });
});

describe("simulateRun", () => {
    it("is deterministic for a seed and reaches both goals", () => {
        const input = {
            character: "Occultist" as const,
            ascension: null,
            pool: BIOMES.forest.enemies,
        };
        const a = simulateRun(input, mulberry32(1));
        expect(simulateRun(input, mulberry32(1))).toEqual(a);
        expect(a.learnedAllAt).not.toBeNull();
        expect(a.targetL3At).not.toBeNull();
        expect(a.longestOffStreak).toBeLessThanOrEqual(CURRENT_RULES.pityThreshold);
        expect(a.ownSeals).toBeGreaterThanOrEqual(9);
    });
});

it("the fairness rule covers the four 2-school classes", () => {
    expect([...TWO_SCHOOL_CLASSES].sort()).toEqual(["Cleric", "Occultist", "Ranger", "Warrior"]);
});
