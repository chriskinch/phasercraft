import { describe, it, expect } from "vitest";
import enemyTypes from "@config/enemies.json";
import { promoteToMiniboss } from "@config/area";
import {
    BESTIARY_MINIBOSSES,
    BESTIARY_SPECIES,
    dropIcon,
    dropName,
    entryBiomes,
    entryDrops,
    entryName,
    entrySpecies,
    isBestiaryId,
    migrateBestiary,
    minibossId,
    revealedSources,
} from "./bestiary";

describe("bestiary species (#636)", () => {
    it("lists every species in enemies.json exactly once", () => {
        expect([...BESTIARY_SPECIES].sort()).toEqual(Object.keys(enemyTypes).sort());
    });

    it("names a species from its id", () => {
        expect(entryName("bog-horror")).toBe("Bog Horror");
        expect(entryName("troll")).toBe("Troll");
    });

    it("lists every biome a species spawns in", () => {
        expect(entryBiomes("imp")).toEqual(["forest", "desert"]);
        expect(entryBiomes("troll")).toEqual(["tundra"]);
    });

    it("lists a species' drops in loot-table order", () => {
        expect(entryDrops("fungant")).toEqual(enemyTypes.fungant.loot_table.map((e) => e.name));
    });
});

describe("miniboss entries", () => {
    it("gives every species its own miniboss entry", () => {
        expect(BESTIARY_MINIBOSSES).toEqual(BESTIARY_SPECIES.map((id) => `miniboss:${id}`));
    });

    it("is a bestiary id only for a real species", () => {
        expect(isBestiaryId("miniboss:orc")).toBe(true);
        expect(isBestiaryId("miniboss:dragon")).toBe(false);
        expect(isBestiaryId("orc")).toBe(true);
    });

    it("names, places and drops as its own entry", () => {
        const orc = minibossId("orc");
        expect(entrySpecies(orc)).toBe("orc");
        expect(entryName(orc)).toBe("Orc Miniboss");
        expect(entryBiomes(orc)).toEqual(entryBiomes("orc"));
        expect(entryDrops(orc)).toEqual(promoteToMiniboss("orc").loot_table.map((e) => e.name));
        expect(entryDrops(orc)).toContain("soul-prism");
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
        const drops = new Set([...BESTIARY_SPECIES, ...BESTIARY_MINIBOSSES].flatMap(entryDrops));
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
            "miniboss:skeleton": { kills: 1, seenDrops: ["bone"] },
        };
        expect(revealedSources(bestiary, "bone")).toEqual([
            "baby-ghoul",
            "satyr",
            "miniboss:skeleton",
        ]);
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
                "miniboss:orc": { kills: 1, seenDrops: ["soul-prism"] },
                dragon: { kills: 1, seenDrops: [] },
                "miniboss:dragon": { kills: 1, seenDrops: [] },
                orc: { kills: -1, seenDrops: [] },
                troll: { kills: 1, seenDrops: [3] },
                boar: { kills: 1 },
            })
        ).toEqual({
            fungant: { kills: 2, seenDrops: ["coin"] },
            "miniboss:orc": { kills: 1, seenDrops: ["soul-prism"] },
        });
    });
});
