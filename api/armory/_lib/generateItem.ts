// Item generator — ported from `services/armory/src/common/generateItem.ts`
// (the legacy AWS armory) with NO algorithm changes, so the new Vercel armory
// produces structurally identical items. Only the seams changed: the input type
// is the hand-written `ItemInput` (instead of `json-schema-to-ts`), constants
// are imported locally, and the stray debug `console.log` was dropped. Prices
// were raised from the legacy 5/15/40/90/200 (maintainer, 2026-12-08).

import { randomUUID } from "node:crypto";
import { findKey, random, sample, sampleSize } from "lodash";
import * as FCG from "fantasy-content-generator";

import { Categories, Stats } from "./constants";
import type { Category, GeneratedItem, ItemInput, Stat, StatGroup } from "./types";

type StatKey = keyof typeof Stats;

interface QualityLevel {
    keys: StatKey[];
    pool: number;
    qualitySort: number;
    cost: number;
}

interface QualityMap {
    [key: string]: QualityLevel;
}

const getRandomStatNames = (number = 1): StatKey[] =>
    sampleSize(Object.values(Stats), number) as StatKey[];

const getQualityMap = (): QualityMap => ({
    common: {
        keys: getRandomStatNames(random(1, 2)),
        pool: random(15, 30),
        qualitySort: 1,
        cost: 20,
    },
    fine: {
        keys: getRandomStatNames(random(1, 3)),
        pool: random(25, 50),
        qualitySort: 2,
        cost: 80,
    },
    rare: {
        keys: getRandomStatNames(random(2, 3)),
        pool: random(40, 80),
        qualitySort: 3,
        cost: 300,
    },
    epic: {
        keys: getRandomStatNames(random(2, 3)),
        pool: random(65, 130),
        qualitySort: 4,
        cost: 1200,
    },
    legendary: {
        keys: getRandomStatNames(random(3, 4)),
        pool: random(110, 220),
        qualitySort: 5,
        cost: 5000,
    },
});

const thing: Record<Category, number> = {
    amulet: 3,
    armor: 30,
    axe: 40,
    bow: 6,
    gem: 10,
    helmet: 50,
    misc: 12,
    staff: 3,
    sword: 24,
};

const getRandomCategory = (): Category => sample(Object.values(Categories)) as Category;
const getIcon = (category: string, max: number) => `${category}_${random(1, max, false)}`;
// The best quality a restock may roll (#1153): the Armory's stock follows the
// biomes the player has opened. A roll above the ceiling becomes the ceiling,
// so the odds below it are today's and the top tiers fold down.
export const QUALITY_CEILINGS = ["rare", "epic", "legendary"] as const;
export type QualityCeiling = (typeof QUALITY_CEILINGS)[number];
export const isQualityCeiling = (value: unknown): value is QualityCeiling =>
    QUALITY_CEILINGS.includes(value as QualityCeiling);

export const getQuality = (roll = Math.random(), ceiling: QualityCeiling = "legendary") => {
    const quality =
        roll < 0.01
            ? "legendary"
            : roll < 0.1
              ? "epic"
              : roll < 0.3
                ? "rare"
                : roll < 0.6
                  ? "fine"
                  : "common";
    if (quality === "legendary" && ceiling !== "legendary") return ceiling;
    if (quality === "epic" && ceiling === "rare") return "rare";
    return quality;
};
const getSet = (category: string) =>
    findKey(
        {
            amulet: ["amulet", "gem", "misc"],
            body: ["armor"],
            helm: ["helmet"],
            weapon: ["axe", "bow", "staff", "sword"],
        },
        (c) => c.includes(category)
    );

const allocateStatIterator = (pool: number, length: number) => {
    let count = 0;
    const statIterator = {
        next: (key: StatKey) => {
            const range = 1 / (length * 2); // E.g 2 stats = 50% mid way so range is from 25% to 75%.
            const deduction = Math.round(pool * random(range, range * 3)); // Percentage of lower to upper range.
            if (count < length - 1) {
                pool -= deduction;
                count++;
                return { value: deduction, done: false, key };
            }
            return { value: pool, done: true, key };
        },
    };
    return statIterator;
};

const getStats = (qualityType: QualityLevel): Stat[] => {
    const keys = qualityType.keys;
    const pool = qualityType.pool;
    const it = allocateStatIterator(pool, keys.length);
    return keys.map((key) => ({
        id: randomUUID(),
        name: key,
        value: it.next(key).value,
    }));
};

const addStatIds = (stats: StatGroup): Stat[] => {
    const keys = Object.keys(stats) as StatKey[];
    return keys.map((key) => ({
        id: randomUUID(),
        name: key,
        value: stats[key]!,
    }));
};

interface MagicItemResult {
    formattedData: { title: string };
}

export const generateItem = (
    data?: ItemInput,
    ceiling: QualityCeiling = "legendary"
): GeneratedItem => {
    const qualityMap: QualityMap = getQualityMap();
    const generated: MagicItemResult = FCG.MagicItems.generate();
    const name = data?.name || generated.formattedData.title;
    const category = data?.category || getRandomCategory();
    const set = data?.set || getSet(category);
    const quality = data?.quality || getQuality(Math.random(), ceiling);
    // Resolved lazily: an unknown quality only fails when a field must fall
    // back to it, so fully-specified items still pass through.
    const level = (): QualityLevel => {
        const found = qualityMap[quality];
        if (!found) throw new Error(`Unknown item quality: ${quality}`);
        return found;
    };
    const qualitySort = data?.qualitySort || level().qualitySort;
    const cost = data?.cost || level().cost;
    const pool = data?.pool || level().pool;
    const categoryMax: number = thing[category];
    const icon = data?.icon || getIcon(category, categoryMax);
    const stats = data?.stats ? addStatIds(data.stats) : getStats(level());

    return { ...data, name, category, set, quality, qualitySort, cost, pool, icon, stats };
};
