// @vitest-environment node
import { describe, it, expect } from "vitest";
import { PASSIVE_DEFS, PASSIVE_DROP_WEIGHT, PASSIVE_TIERS, PASSIVE_TYPES } from "@/types/game";
import type { PassiveTier, PassiveType } from "@/types/game";
import { ASCENDED_SCHOOLS } from "@/config/classes";
import { mulberry32 } from "@/perf/rng";
import { passiveSchool } from "./passiveStatus";
import {
    PASSIVE_BOSS_FLOOR,
    PASSIVE_DROP_POOL,
    PASSIVE_PITY_STEP,
    PASSIVE_TIER_RARITY,
    nextPassivePity,
    passiveTierWeights,
    rollPassiveDrop,
    rollPassiveTier,
} from "./passiveDrops";

// Passive scroll drops (#894): tier roll weighted 50/28/15/6/1, pushed up by
// difficulty via each tier's rarity boost, floored at epic for bosses, then a
// passive of that tier picked uniformly.

const ROLLS = 100_000;

// Share of each tier over ROLLS seeded rolls.
const shares = (multiplier: number, boss: boolean, seed = 894): Record<PassiveTier, number> => {
    const rng = mulberry32(seed);
    const counts = Object.fromEntries(PASSIVE_TIERS.map((t) => [t, 0])) as Record<
        PassiveTier,
        number
    >;
    for (let i = 0; i < ROLLS; i++) counts[rollPassiveTier(multiplier, boss, rng)]++;
    return Object.fromEntries(PASSIVE_TIERS.map((t) => [t, counts[t] / ROLLS])) as Record<
        PassiveTier,
        number
    >;
};

const expected = (weights: Record<PassiveTier, number>): Record<PassiveTier, number> => {
    const total = PASSIVE_TIERS.reduce((sum, t) => sum + weights[t], 0);
    return Object.fromEntries(PASSIVE_TIERS.map((t) => [t, weights[t] / total])) as Record<
        PassiveTier,
        number
    >;
};

const expectShares = (actual: Record<PassiveTier, number>, want: Record<PassiveTier, number>) => {
    for (const tier of PASSIVE_TIERS) expect(actual[tier]).toBeCloseTo(want[tier], 2);
};

const meanTier = (s: Record<PassiveTier, number>) =>
    PASSIVE_TIERS.reduce((sum, t, i) => sum + s[t] * i, 0);

describe("passive drop pool", () => {
    it("maps tiers to loot rarities: fine is uncommon, the rest by name", () => {
        expect(PASSIVE_TIER_RARITY).toEqual({
            common: "common",
            fine: "uncommon",
            rare: "rare",
            epic: "epic",
            legendary: "legendary",
        });
    });

    it("has something to drop at every tier", () => {
        for (const tier of PASSIVE_TIERS) expect(PASSIVE_DROP_POOL[tier].length).toBeGreaterThan(0);
    });

    it("holds each passive under its own tier", () => {
        for (const tier of PASSIVE_TIERS) {
            for (const id of PASSIVE_DROP_POOL[tier]) expect(PASSIVE_DEFS[id].tier).toBe(tier);
        }
    });

    it("drops every base-school passive, off-school ones included", () => {
        const pooled = PASSIVE_TIERS.flatMap((tier) => PASSIVE_DROP_POOL[tier]);
        const baseSchool = PASSIVE_TYPES.filter((id) => {
            const school = passiveSchool(id);
            return school === null || !(ASCENDED_SCHOOLS as readonly string[]).includes(school);
        });
        expect([...pooled].sort()).toEqual([...baseSchool].sort());
    });

    it("never drops a combo-school passive", () => {
        const pooled = PASSIVE_TIERS.flatMap((tier) => PASSIVE_DROP_POOL[tier]);
        for (const id of pooled) {
            expect(ASCENDED_SCHOOLS as readonly string[]).not.toContain(passiveSchool(id));
        }
    });
});

describe("passiveTierWeights", () => {
    it("is PASSIVE_DROP_WEIGHT at multiplier 1", () => {
        expect(passiveTierWeights(1, false)).toEqual(PASSIVE_DROP_WEIGHT);
    });

    it("scales each tier by its rarity boost: 1 + (multiplier − 1) × k", () => {
        // k: common 0, uncommon 0.5, rare 1, epic 2, legendary 3.
        expect(passiveTierWeights(3, false)).toEqual({
            common: 50,
            fine: 56,
            rare: 45,
            epic: 30,
            legendary: 7,
        });
    });

    it("zeroes a boss's tiers below the epic floor", () => {
        expect(PASSIVE_BOSS_FLOOR).toBe("epic");
        expect(passiveTierWeights(1, true)).toEqual({
            common: 0,
            fine: 0,
            rare: 0,
            epic: 6,
            legendary: 1,
        });
    });
});

describe("rollPassiveTier (seeded)", () => {
    it("matches the 50/28/15/6/1 weights at multiplier 1", () => {
        expectShares(shares(1, false), expected(PASSIVE_DROP_WEIGHT));
    });

    it("matches the boosted weights at a higher difficulty", () => {
        expectShares(shares(3, false), expected(passiveTierWeights(3, false)));
    });

    it("shifts towards higher tiers as difficulty rises", () => {
        const low = shares(1, false);
        const mid = shares(2, false);
        const high = shares(4, false);
        expect(meanTier(mid)).toBeGreaterThan(meanTier(low));
        expect(meanTier(high)).toBeGreaterThan(meanTier(mid));
        expect(high.common).toBeLessThan(low.common);
        expect(high.legendary).toBeGreaterThan(low.legendary);
        expect(high.epic).toBeGreaterThan(low.epic);
    });

    it.each([1, 2, 4])("never rolls below epic for a boss at multiplier %s", (multiplier) => {
        const s = shares(multiplier, true);
        expect(s.common + s.fine + s.rare).toBe(0);
        expectShares(s, expected(passiveTierWeights(multiplier, true)));
    });

    it("walks the bands in tier order at the edges of the range", () => {
        expect(rollPassiveTier(1, false, () => 0)).toBe("common");
        expect(rollPassiveTier(1, false, () => 0.4999)).toBe("common");
        expect(rollPassiveTier(1, false, () => 0.5)).toBe("fine");
        expect(rollPassiveTier(1, false, () => 0.9999)).toBe("legendary");
        expect(rollPassiveTier(1, true, () => 0)).toBe("epic");
        expect(rollPassiveTier(1, true, () => 0.9999)).toBe("legendary");
    });
});

describe("rollPassiveDrop", () => {
    it("is deterministic for a given rng", () => {
        const a = Array.from(
            { length: 50 },
            (
                (rng) => () =>
                    rollPassiveDrop(2, false, rng)
            )(mulberry32(1))
        );
        const b = Array.from(
            { length: 50 },
            (
                (rng) => () =>
                    rollPassiveDrop(2, false, rng)
            )(mulberry32(1))
        );
        expect(a).toEqual(b);
    });

    it("picks within the rolled tier by the second draw", () => {
        const draws = (tierRoll: number, pick: number) => {
            const queue = [tierRoll, pick];
            return () => queue.shift()!;
        };
        const commons = PASSIVE_DROP_POOL.common;
        expect(rollPassiveDrop(1, false, draws(0, 0))).toBe(commons[0]);
        expect(rollPassiveDrop(1, false, draws(0, 0.9999))).toBe(commons.at(-1));
        expect(PASSIVE_DEFS[rollPassiveDrop(1, true, draws(0, 0.5))].tier).toBe("epic");
    });

    it("picks every passive of a tier about equally (uniform within tier)", () => {
        const rng = mulberry32(42);
        const counts = new Map<PassiveType, number>();
        let epics = 0;
        for (let i = 0; i < ROLLS; i++) {
            const id = rollPassiveDrop(1, true, rng);
            if (PASSIVE_DEFS[id].tier !== "epic") continue;
            epics++;
            counts.set(id, (counts.get(id) ?? 0) + 1);
        }
        const pool = PASSIVE_DROP_POOL.epic;
        expect(counts.size).toBe(pool.length);
        for (const id of pool) expect(counts.get(id)! / epics).toBeCloseTo(1 / pool.length, 2);
    });

    it("never drops a common, fine or rare passive from a boss", () => {
        const rng = mulberry32(7);
        for (let i = 0; i < 10_000; i++) {
            expect(["epic", "legendary"]).toContain(
                PASSIVE_DEFS[rollPassiveDrop(1, true, rng)].tier
            );
        }
    });
});

// Legendary bad-luck protection (#900): each non-legendary drop adds
// PASSIVE_PITY_STEP to the base legendary weight, before the difficulty boost.
describe("legendary pity", () => {
    it("adds 0.25 per pity to the legendary weight: 1 → 1.25 → 1.5", () => {
        expect(PASSIVE_PITY_STEP).toBe(0.25);
        expect([0, 1, 2, 3].map((pity) => passiveTierWeights(1, false, pity).legendary)).toEqual([
            1, 1.25, 1.5, 1.75,
        ]);
    });

    it("leaves every other tier's weight alone", () => {
        const others = (pity: number) => ({ ...passiveTierWeights(3, false, pity), legendary: 0 });
        expect(others(40)).toEqual(others(0));
    });

    it("applies the difficulty boost after the pity: (1 + 0.25 × pity) × boost", () => {
        // Legendary k = 3: boost 7 at multiplier 3.
        expect(passiveTierWeights(3, false, 4).legendary).toBe(14);
    });

    it("applies to boss rolls too", () => {
        expect(passiveTierWeights(1, true, 2)).toEqual({
            common: 0,
            fine: 0,
            rare: 0,
            epic: 6,
            legendary: 1.5,
        });
    });

    it("defaults to no pity", () => {
        expect(passiveTierWeights(2, false)).toEqual(passiveTierWeights(2, false, 0));
        expect(rollPassiveTier(1, false, () => 0.985)).toBe("epic");
    });

    it("widens the legendary band at the top of the range", () => {
        // Pity 0: legendary is the top 1/100. Pity 4: the top 2/101 ≈ 1.98%.
        expect(rollPassiveTier(1, false, () => 0.985, 0)).toBe("epic");
        expect(rollPassiveTier(1, false, () => 0.985, 4)).toBe("legendary");
        expect(PASSIVE_DEFS[rollPassiveDrop(1, false, () => 0.985, 4)].tier).toBe("legendary");
    });

    it("nextPassivePity adds one for a non-legendary tier and resets on a legendary", () => {
        expect(nextPassivePity(0, "common")).toBe(1);
        expect(nextPassivePity(1, "fine")).toBe(2);
        expect(nextPassivePity(2, "rare")).toBe(3);
        expect(nextPassivePity(3, "epic")).toBe(4);
        expect(nextPassivePity(4, "legendary")).toBe(0);
        expect(nextPassivePity(0, "legendary")).toBe(0);
    });

    it("shifts a seeded roll's legendary share up with pity", () => {
        const seededShare = (pity: number) => {
            const rng = mulberry32(900);
            let hits = 0;
            for (let i = 0; i < ROLLS; i++) {
                if (rollPassiveTier(1, false, rng, pity) === "legendary") hits++;
            }
            return hits / ROLLS;
        };
        const expectedShare = (pity: number) =>
            expected(passiveTierWeights(1, false, pity)).legendary;
        expect(seededShare(0)).toBeCloseTo(expectedShare(0), 2);
        expect(seededShare(20)).toBeCloseTo(expectedShare(20), 2);
        expect(seededShare(20)).toBeGreaterThan(5 * seededShare(0));
    });

    // Rolls passive drops in sequence, carrying the pity count as the save does,
    // and returns the mean number of drops per legendary.
    const dropsPerLegendary = (boss: boolean, withPity: boolean, seed: number): number => {
        const rng = mulberry32(seed);
        const DROPS = 400_000;
        let pity = 0;
        let legendaries = 0;
        for (let i = 0; i < DROPS; i++) {
            const tier = rollPassiveTier(1, boss, rng, withPity ? pity : 0);
            if (tier === "legendary") legendaries++;
            pity = nextPassivePity(pity, tier);
        }
        return DROPS / legendaries;
    };

    // Exact expectations at multiplier 1: 22.63 drops per legendary with pity
    // (100 without); a boss 4.63 (7 without). The tolerances are several
    // standard errors at 400k drops.
    it("averages ~23 passive drops per legendary instead of ~100 (seeded)", () => {
        expect(Math.abs(dropsPerLegendary(false, true, 900) - 22.63)).toBeLessThan(1);
        expect(Math.abs(dropsPerLegendary(false, false, 900) - 100)).toBeLessThan(5);
    });

    it("shortens a boss's wait too: ~4.6 drops per legendary instead of 7 (seeded)", () => {
        expect(Math.abs(dropsPerLegendary(true, true, 901) - 4.63)).toBeLessThan(0.2);
        expect(Math.abs(dropsPerLegendary(true, false, 901) - 7)).toBeLessThan(0.3);
    });
});
