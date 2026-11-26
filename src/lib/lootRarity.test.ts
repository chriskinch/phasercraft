// @vitest-environment node
import { describe, it, expect } from "vitest";
import enemyTypes from "@config/enemies.json";
import { MINIBOSS_PINNED_LOOT, promoteToMiniboss } from "@config/area";
import type { EnemyConfig, EnemyType, LootTable } from "@/types/game";
import { MONSTER_PART_SOURCES, MONSTER_PART_TYPES } from "@/types/game";
import Common from "@entities/Loot/Common";
import Fine from "@entities/Loot/Fine";
import Rare from "@entities/Loot/Rare";
import Epic from "@entities/Loot/Epic";
import Legendary from "@entities/Loot/Legendary";
import {
    LOOT_RARITY,
    RARITY_BOOST,
    RARITY_COLOR,
    boostLootTable,
    rarityBoost,
    tierRarity,
    type LootRarity,
} from "./lootRarity";

const TABLE: LootTable = [
    { name: "coin", rate: 60, bonus: 2 },
    { name: "gem", rate: 20, bonus: 2 },
    { name: "scroll", rate: 5, bonus: 0 },
    { name: "special", rate: 1, bonus: 0 },
];

const rate = (table: LootTable, name: string) => table.find((i) => i.name === name)!.rate;

describe("LOOT_RARITY", () => {
    it("gives every kind of loot an enemy can drop a rarity", () => {
        const names = new Set(
            Object.values(enemyTypes).flatMap((e) =>
                (e as EnemyConfig).loot_table.map((item) => item.name)
            )
        );
        names.forEach((name) => expect(LOOT_RARITY).toHaveProperty(name));
    });

    it("ships common 0, uncommon 0.5, rare 1, epic 2, legendary 3", () => {
        expect(RARITY_BOOST).toEqual({ common: 0, uncommon: 0.5, rare: 1, epic: 2, legendary: 3 });
        expect(LOOT_RARITY.coin).toBe("common");
        expect(LOOT_RARITY.gem).toBe("uncommon");
        expect(LOOT_RARITY.ichor).toBe("uncommon");
        expect(LOOT_RARITY.scroll).toBe("rare");
        expect(LOOT_RARITY.passive).toBe("rare");
        expect(LOOT_RARITY.special).toBe("epic");
    });
});

// #894 adds `legendary` for the passive tier roll only: every existing kind of
// loot keeps its rarity, so loot tables boost exactly as before.
describe("legendary rarity (#894)", () => {
    it("colours legendary #ff9900, alongside the other rarities", () => {
        expect(RARITY_COLOR).toEqual({
            common: "#bbbbbb",
            uncommon: "#00dd00",
            rare: "#0077ff",
            epic: "#9900ff",
            legendary: "#ff9900",
        });
    });

    it("matches the gear quality colours (uncommon is fine)", () => {
        // `color` is copied from the tier's config by Item's Object.assign.
        const gear: Record<LootRarity, object> = {
            common: new Common(),
            uncommon: new Fine(),
            rare: new Rare(),
            epic: new Epic(),
            legendary: new Legendary(),
        };
        for (const [rarity, item] of Object.entries(gear) as [LootRarity, object][]) {
            expect((item as { color?: unknown }).color).toBe(RARITY_COLOR[rarity]);
        }
    });

    it("is on no loot-table entry", () => {
        expect(Object.values(LOOT_RARITY)).not.toContain("legendary");
    });

    it("leaves every enemy's boosted loot (bar the new passive entry) unchanged", () => {
        const before: Record<string, number> = { common: 0, uncommon: 0.5, rare: 1, epic: 2 };
        for (const config of Object.values(enemyTypes) as EnemyConfig[]) {
            const table = config.loot_table.filter((item) => item.name !== "passive");
            for (const multiplier of [1, 1.5, 3, 6]) {
                const want = table.map((item) => {
                    const boost = 1 + (multiplier - 1) * before[LOOT_RARITY[item.name]]!;
                    return {
                        ...item,
                        rate: Math.round(item.rate * boost),
                        bonus: Math.round(item.bonus * boost),
                    };
                });
                expect(boostLootTable(table, multiplier)).toEqual(want);
            }
        }
    });
});

describe("monster part rarity (#630)", () => {
    it("maps species tier to rarity: 1–2 common, 3 uncommon, 4–5 rare, 6 epic", () => {
        expect([1, 2, 3, 4, 5, 6].map(tierRarity)).toEqual([
            "common",
            "common",
            "uncommon",
            "rare",
            "rare",
            "epic",
        ]);
    });

    it("registers every monster part at its species' tier rarity", () => {
        for (const type of MONSTER_PART_TYPES) {
            expect(LOOT_RARITY[type]).toBe(tierRarity(MONSTER_PART_SOURCES[type].tier));
        }
        expect(LOOT_RARITY["spore-cap"]).toBe("common");
        expect(LOOT_RARITY["orc-tooth"]).toBe("uncommon");
        expect(LOOT_RARITY["troll-hide"]).toBe("rare");
        expect(LOOT_RARITY["rune-shard"]).toBe("rare");
        expect(LOOT_RARITY["grave-dust"]).toBe("epic");
    });

    it("boosts a monster part by its rarity", () => {
        const table: LootTable = [{ name: "grave-dust", rate: 10, bonus: 1 }];
        expect(boostLootTable(table, 3)[0]!.rate).toBe(50); // epic: 1 + 2 × 2
    });
});

describe("rarityBoost", () => {
    it.each([
        ["coin", 1, 1],
        ["coin", 3, 1],
        ["coin", 6, 1],
        ["gem", 1, 1],
        ["gem", 3, 2],
        ["gem", 6, 3.5],
        ["scroll", 1, 1],
        ["scroll", 3, 3],
        ["scroll", 6, 6],
        ["special", 1, 1],
        ["special", 3, 5],
        ["special", 6, 11],
    ] as const)("%s at ×%s is ×%s", (name, multiplier, expected) => {
        expect(rarityBoost(name, multiplier)).toBeCloseTo(expected);
    });
});

describe("boostLootTable", () => {
    it("returns today's table unchanged at multiplier 1", () => {
        expect(boostLootTable(TABLE, 1)).toEqual(TABLE);
    });

    it("leaves every real enemy and miniboss table exactly as today at multiplier 1", () => {
        (Object.keys(enemyTypes) as EnemyType[]).forEach((id) => {
            const table = (enemyTypes[id] as EnemyConfig).loot_table;
            expect(boostLootTable(table, 1)).toEqual(table);
            const miniboss = promoteToMiniboss(id).loot_table;
            expect(boostLootTable(miniboss, 1, MINIBOSS_PINNED_LOOT)).toEqual(miniboss);
        });
    });

    it("leaves common loot alone and raises the rarer the faster", () => {
        const boosted = boostLootTable(TABLE, 6);

        expect(rate(boosted, "coin")).toBe(60);
        expect(rate(boosted, "gem")).toBe(70);
        // 5% → 30% and 1% → 11% at the tundra's far edge.
        expect(rate(boosted, "scroll")).toBe(30);
        expect(rate(boosted, "special")).toBe(11);
    });

    it("scales each entry's bonus roll alongside its rate", () => {
        expect(boostLootTable(TABLE, 6).find((i) => i.name === "gem")!.bonus).toBe(7);
    });

    it("leaves pinned entries exactly as they are", () => {
        const pinned = boostLootTable(TABLE, 6, new Set(["special", "scroll"]));

        expect(rate(pinned, "special")).toBe(1);
        expect(rate(pinned, "scroll")).toBe(5);
        expect(rate(pinned, "gem")).toBe(70);
    });

    it("keeps a miniboss to exactly one special, scroll, passive and schematic at any difficulty", () => {
        expect([...MINIBOSS_PINNED_LOOT].sort()).toEqual([
            "passive",
            "schematic",
            "scroll",
            "soul-prism",
            "special",
        ]);
        (Object.keys(enemyTypes) as EnemyType[]).forEach((id) => {
            const miniboss = promoteToMiniboss(id).loot_table;
            const boosted = boostLootTable(miniboss, 6, MINIBOSS_PINNED_LOOT);
            expect(rate(boosted, "special")).toBe(rate(miniboss, "special"));
            expect(rate(boosted, "scroll")).toBe(rate(miniboss, "scroll"));
            expect(rate(boosted, "passive")).toBe(rate(miniboss, "passive"));
            expect(rate(boosted, "schematic")).toBe(rate(miniboss, "schematic"));
            expect(rate(boosted, "soul-prism")).toBe(0.25);
        });
    });
});
