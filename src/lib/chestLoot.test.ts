import { describe, expect, it } from "vitest";
import enemyTypes from "@config/enemies";
import { MINIBOSS_SCALING, promoteToMiniboss } from "@config/area";
import { SPECIAL_DROP_RATE, type EnemyConfig } from "@/types/game";
import {
    CHEST_LOOT,
    CHEST_SPOT_CHANCE,
    chestLoot,
    chestTreasure,
    chestSize,
    chestSpecies,
    readChests,
    type ChestMapObject,
} from "./chestLoot";

const boar = enemyTypes.boar as EnemyConfig;
const rate = (table: { name: string; rate: number }[], name: string) =>
    table.find((item) => item.name === name)?.rate;

describe("chestLoot", () => {
    const kill = (name: string) => rate(boar.loot_table, name)!;
    const miniboss = promoteToMiniboss("boar").loot_table;

    it("makes a small chest several kills' worth, coins worth more", () => {
        const loot = chestLoot("small", "boar", 1, () => 0);

        expect(rate(loot.loot_table, "coin")).toBe(kill("coin") * CHEST_LOOT.small.loot);
        expect(rate(loot.loot_table, "boar-tusk")).toBe(kill("boar-tusk") * CHEST_LOOT.small.loot);
        expect(loot.coin_multiplier).toBe(boar.coin_multiplier * CHEST_LOOT.small.coin);
        expect(loot.boss).toBe(false);
        expect(loot.tier).toBe(boar.tier);
    });

    it("guarantees a small chest one treasure on top", () => {
        const loot = chestLoot("small", "boar", 1, () => 0);

        expect(loot.loot_table.at(-1)).toEqual({ name: "scroll", rate: 100, bonus: 0 });
        expect(loot.loot_table).toHaveLength(boar.loot_table.length + 1);
    });

    it("picks the treasure by weight", () => {
        expect(chestTreasure(() => 0)).toBe("scroll");
        expect(chestTreasure(() => 0.5)).toBe("passive");
        expect(chestTreasure(() => 0.8)).toBe("schematic");
        expect(chestTreasure(() => 0.99)).toBe("special");
    });

    it("makes a large chest richer than its miniboss", () => {
        const loot = chestLoot("large", "boar", 1);
        const { loot: more, coin, pinned, soulPrism } = CHEST_LOOT.large;

        expect(rate(loot.loot_table, "coin")).toBe(rate(miniboss, "coin")! * more);
        for (const name of ["special", "scroll", "passive", "schematic"]) {
            expect(rate(loot.loot_table, name)).toBe(100 * pinned);
        }
        expect(rate(loot.loot_table, "soul-prism")).toBe(soulPrism);
        expect(loot.coin_multiplier).toBe(MINIBOSS_SCALING.coin_multiplier * coin);
        expect(loot.boss).toBe(true);
    });

    it("scales with distance but keeps the large chest's one-offs pinned", () => {
        const near = chestLoot("large", "boar", 1);
        const far = chestLoot("large", "boar", 3);

        expect(rate(far.loot_table, "special")).toBe(
            SPECIAL_DROP_RATE.miniboss * CHEST_LOOT.large.pinned
        );
        expect(rate(far.loot_table, "gem")!).toBeGreaterThan(rate(near.loot_table, "gem")!);
        expect(far.coin_multiplier).toBe(near.coin_multiplier * 3);
        expect(chestLoot("small", "boar", 3).coin_multiplier).toBe(
            chestLoot("small", "boar", 1).coin_multiplier * 3
        );
    });
});

describe("chestSpecies", () => {
    it("picks from the pool by the roll", () => {
        expect(chestSpecies(["boar", "imp"], () => 0)).toBe("boar");
        expect(chestSpecies(["boar", "imp"], () => 0.99)).toBe("imp");
    });

    it("throws on an empty pool", () => {
        expect(() => chestSpecies([])).toThrow();
    });
});

describe("readChests", () => {
    const chest = (props: ChestMapObject["properties"] = []): ChestMapObject => ({
        name: "chest",
        x: 16,
        y: 32,
        properties: props,
    });
    const spot = (props: ChestMapObject["properties"] = []): ChestMapObject => ({
        name: "chest-spot",
        x: 48,
        y: 64,
        properties: props,
    });

    it("places every chest at its scaled position, with its size", () => {
        const placed = readChests(
            [chest([{ name: "size", value: "large" }]), chest(), { name: "anchor" }],
            2,
            () => 0
        );

        expect(placed).toEqual([
            { id: "chest-0", size: "large", x: 32, y: 64 },
            { id: "chest-1", size: "small", x: 32, y: 64 },
        ]);
    });

    it("places a small chest at a chest-spot only under its default 25% roll", () => {
        expect(CHEST_SPOT_CHANCE).toBe(0.25);
        expect(readChests([spot()], 2, () => 0.24)).toEqual([
            { id: "chest-0", size: "small", x: 96, y: 128 },
        ]);
        expect(readChests([spot()], 2, () => 0.25)).toEqual([]);
    });

    it("honours a chest-spot's chance property", () => {
        const always = spot([{ name: "chance", value: 1 }]);
        const never = spot([{ name: "chance", value: 0 }]);

        expect(readChests([always], 1, () => 0.99)).toHaveLength(1);
        expect(readChests([never], 1, () => 0)).toEqual([]);
    });

    it("never rolls for a plain chest", () => {
        let rolls = 0;
        readChests([chest()], 1, () => {
            rolls++;
            return 0;
        });
        expect(rolls).toBe(0);
    });

    it("reads anything but large as small", () => {
        expect(chestSize("large")).toBe("large");
        expect(chestSize("huge")).toBe("small");
        expect(chestSize(undefined)).toBe("small");
    });
});
