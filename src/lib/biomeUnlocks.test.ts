import { describe, it, expect } from "vitest";
import {
    isUnlocked,
    lockHint,
    migrateBossKills,
    migrateFoundArenas,
    migrateUnlockedBiomes,
    opensNext,
    unlockBanner,
    unlockedBy,
    withUnlocked,
} from "./biomeUnlocks";

// Biome unlocks (#1155): the order, the picker text and save migration.

describe("biome unlocks", () => {
    it("chains Forest → Desert → Tundra", () => {
        expect(unlockedBy("forest")).toBeNull();
        expect(unlockedBy("desert")).toBe("forest");
        expect(unlockedBy("tundra")).toBe("desert");
        expect(opensNext("forest")).toBe("desert");
        expect(opensNext("tundra")).toBeNull();
    });

    it("keeps the Forest open whatever the list says", () => {
        expect(isUnlocked([], "forest")).toBe(true);
        expect(isUnlocked(["forest"], "desert")).toBe(false);
        expect(withUnlocked(["forest", "desert"], "forest", false)).toEqual(["forest", "desert"]);
    });

    it("adds and removes a biome in biome order", () => {
        expect(withUnlocked(["forest"], "tundra", true)).toEqual(["forest", "tundra"]);
        expect(withUnlocked(["forest", "tundra"], "desert", true)).toEqual([
            "forest",
            "desert",
            "tundra",
        ]);
        expect(withUnlocked(["forest", "desert"], "desert", false)).toEqual(["forest"]);
    });

    it("names the boss of the biome before in the lock line", () => {
        expect(lockHint("desert")).toBe("Defeat the Thornmane in the Forest");
        expect(lockHint("tundra")).toBe("Defeat the Dune Wyrm in the Desert");
    });

    it("banners a first kill with the biome it opens, and none after the last (#1156)", () => {
        expect(unlockBanner("forest")).toBe("The way to the Desert is open");
        expect(unlockBanner("desert")).toBe("The way to the Tundra is open");
        expect(unlockBanner("tundra")).toBeNull();
    });

    it("loads saved found arenas, dropping unknown ids (#1156)", () => {
        expect(migrateFoundArenas(undefined)).toEqual([]);
        expect(migrateFoundArenas(["tundra", "nowhere", "forest"])).toEqual(["forest", "tundra"]);
    });

    it("loads a save from before locks with every biome open", () => {
        expect(migrateUnlockedBiomes(undefined)).toEqual(["forest", "desert", "tundra"]);
        expect(migrateUnlockedBiomes("junk")).toEqual(["forest", "desert", "tundra"]);
    });

    it("loads a saved list, dropping unknown ids and keeping the Forest", () => {
        expect(migrateUnlockedBiomes(["desert", "swamp"])).toEqual(["forest", "desert"]);
        expect(migrateUnlockedBiomes([])).toEqual(["forest"]);
    });

    it("keeps only whole positive kill counts for known biomes", () => {
        expect(migrateBossKills({ forest: 2, desert: 0, tundra: 1.5, swamp: 3 })).toEqual({
            forest: 2,
        });
        expect(migrateBossKills(null)).toEqual({});
    });
});
