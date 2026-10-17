import { describe, it, expect } from "vitest";
import enemyTypes from "@config/enemies.json";
import {
    BESTIARY_SPECIES,
    dropIcon,
    dropName,
    migrateBestiary,
    revealedSources,
    speciesBiomes,
    speciesDrops,
    speciesName,
} from "./bestiary";

describe("bestiary species (#636)", () => {
    it("lists every species in enemies.json exactly once", () => {
        expect([...BESTIARY_SPECIES].sort()).toEqual(Object.keys(enemyTypes).sort());
    });

    it("names a species from its id", () => {
        expect(speciesName("bog-horror")).toBe("Bog Horror");
        expect(speciesName("troll")).toBe("Troll");
    });

    it("lists every biome a species spawns in", () => {
        expect(speciesBiomes("imp")).toEqual(["forest", "desert"]);
        expect(speciesBiomes("troll")).toEqual(["tundra"]);
    });

    it("lists a species' drops in loot-table order", () => {
        expect(speciesDrops("fungant")).toEqual(enemyTypes.fungant.loot_table.map((e) => e.name));
    });
});

describe("drop names and icons", () => {
    it("names parts, specials and the generic entries", () => {
        expect(dropName("spore-cap")).toBe("Spore Cap");
        expect(dropName("lich-phylactery")).toBe("Lich Phylactery");
        expect(dropName("coin")).toBe("Coins");
        expect(dropName("special")).toBe("Special item");
    });

    it("has a picture for every drop but the random special", () => {
        const drops = new Set(BESTIARY_SPECIES.flatMap(speciesDrops));
        for (const drop of drops) {
            if (drop === "special") expect(dropIcon(drop)).toBeNull();
            else expect(dropIcon(drop)).toMatch(/\.png$/);
        }
    });
});

describe("revealedSources", () => {
    it("lists only species the drop was picked up from, in bestiary order", () => {
        const bestiary = {
            satyr: { kills: 3, seenDrops: ["bone"] },
            "baby-ghoul": { kills: 1, seenDrops: ["bone", "coin"] },
            ghoul: { kills: 2, seenDrops: [] },
        };
        expect(revealedSources(bestiary, "bone")).toEqual(["baby-ghoul", "satyr"]);
        expect(revealedSources(bestiary, "ichor")).toEqual([]);
    });
});

describe("migrateBestiary", () => {
    it("defaults a save without a bestiary to empty", () => {
        expect(migrateBestiary(undefined)).toEqual({});
        expect(migrateBestiary("junk")).toEqual({});
    });

    it("keeps valid entries and drops unknown species and malformed ones", () => {
        expect(
            migrateBestiary({
                fungant: { kills: 2, seenDrops: ["coin"] },
                dragon: { kills: 1, seenDrops: [] },
                orc: { kills: -1, seenDrops: [] },
                troll: { kills: 1, seenDrops: [3] },
                boar: { kills: 1 },
            })
        ).toEqual({ fungant: { kills: 2, seenDrops: ["coin"] } });
    });
});
