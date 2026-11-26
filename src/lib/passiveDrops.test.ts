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
    PASSIVE_TIER_RARITY,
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
