// @vitest-environment node
import { describe, it, expect } from "vitest";
import enemyTypes from "@config/enemies";
import { promoteToMiniboss } from "@config/area";
import {
    BESTIARY_MINIBOSSES,
    BESTIARY_SPECIES,
    dropIcon,
    dropName,
    entryBiomes,
    entryDrops,
    HIDDEN_DROPS,
    sealedSchool,
    BESTIARY_BIOMES,
    BESTIARY_FILTER_KEYS,
    entryFilterKeys,
    entryName,
    entryScrollSchools,
    entrySpecies,
    isBestiaryId,
    isBoss,
    isMiniboss,
    migrateBestiary,
    minibossId,
    revealedSources,
    sealedDrop,
} from "./bestiary";
import { speciesScrollSchools } from "./sealedScrolls";
import { BIOMES } from "@/scenes/biomes/biomes";

describe("bestiary species (#636)", () => {
    it("lists every species in config/enemies/ exactly once", () => {
        expect([...BESTIARY_SPECIES].sort()).toEqual(Object.keys(enemyTypes).sort());
    });

    it("names a species from its id", () => {
        expect(entryName("bog-horror")).toBe("Bog Horror");
        expect(entryName("troll")).toBe("Troll");
    });

    it("lists every biome a species spawns in", () => {
        expect(entryBiomes("imp")).toEqual(["forest", "desert"]);
        // The Ogre Midden's POI-only troll (#1105) also lists under the forest.
        expect(entryBiomes("troll")).toEqual(["forest", "tundra"]);
    });

    // POI-only species (#1107) spawn from POI anchors, never the random pool,
    // but still get a bestiary entry under their biome.
    it("lists the POI-only Fairy Queen under the forest, outside its spawn pool", () => {
        expect(BIOMES.forest.enemies).not.toContain("fairy-queen");
        expect(entryBiomes("fairy-queen")).toEqual(["forest"]);
        expect(entryName("fairy-queen")).toBe("Fairy Queen");
        const forest = BESTIARY_BIOMES.find(({ biome }) => biome === "forest")!.ids;
        expect(forest).toContain("fairy-queen");
        expect(forest).toContain(minibossId("fairy-queen"));
    });

    it("lists a species' drops in loot-table order, bar coins and gems", () => {
        expect(entryDrops("fungant")).toEqual(
            enemyTypes.fungant.loot_table.map((e) => e.name).filter((n) => !HIDDEN_DROPS.has(n))
        );
        expect(entryDrops("fungant")).toContain("scrap");
        expect(entryDrops("fungant")).not.toContain("coin");
        expect(entryDrops("fungant")).not.toContain("gem");
        expect(entryDrops("fungant")).not.toContain("scroll");
        expect(entryDrops("fungant")).not.toContain("schematic");
    });
});

describe("miniboss entries", () => {
    it("gives every species but the biome bosses its own miniboss entry", () => {
        expect(BESTIARY_MINIBOSSES).toEqual(
            BESTIARY_SPECIES.filter((id) => !isBoss(id)).map((id) => `miniboss:${id}`)
        );
        expect(isMiniboss("miniboss:thornmane")).toBe(false);
    });

    it("lists each biome boss once, under its own biome (#1156)", () => {
        for (const id of ["thornmane", "dune-wyrm", "winter-king"]) {
            expect(isBoss(id)).toBe(true);
            expect(BESTIARY_SPECIES).toContain(id);
        }
        expect(entryBiomes("thornmane")).toEqual(["forest"]);
        expect(entryName("dune-wyrm")).toBe("Dune Wyrm");
        expect(entryName("winter-king")).toBe("Winter King");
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
        expect(entryDrops(orc)).toEqual(
            promoteToMiniboss("orc")
                .loot_table.map((e) => e.name)
                .filter((n) => !HIDDEN_DROPS.has(n))
        );
        expect(entryDrops(orc)).toContain("soul-prism");
    });
});

describe("drop names and icons", () => {
    it("names parts, specials and the generic entries", () => {
        expect(dropName("spore-cap")).toBe("Spore Cap");
        expect(dropName("lich-phylactery")).toBe("Lich Phylactery");
        expect(dropName("special")).toBe("Special item");
    });

    it("has a picture for every drop the bestiary lists but the random special", () => {
        const drops = new Set([...BESTIARY_SPECIES, ...BESTIARY_MINIBOSSES].flatMap(entryDrops));
        for (const drop of drops) {
            if (drop === "special") expect(dropIcon(drop)).toBeNull();
            else expect(dropIcon(drop)).toMatch(/\.png$/);
        }
    });
});

describe("revealedSources", () => {
    it("lists only entries the drop was picked up from, in bestiary order", () => {
        const bestiary = {
            skeleton: { kills: 2, seenDrops: ["bone", "coin"] },
            ghoul: { kills: 2, seenDrops: [] },
            "miniboss:skeleton": { kills: 1, seenDrops: ["bone"] },
        };
        expect(revealedSources(bestiary, "bone")).toEqual(["skeleton", "miniboss:skeleton"]);
        expect(revealedSources(bestiary, "orc-tooth")).toEqual([]);
    });

    it("never names a source for scrolls or schematics", () => {
        const bestiary = { skeleton: { kills: 2, seenDrops: ["scroll", "schematic"] } };
        expect(revealedSources(bestiary, "scroll")).toEqual([]);
        expect(revealedSources(bestiary, "schematic")).toEqual([]);
    });

    it("never names a source for coins or gems", () => {
        expect(revealedSources({ skeleton: { kills: 2, seenDrops: ["coin"] } }, "coin")).toEqual(
            []
        );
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

describe("entry scroll schools (#1063)", () => {
    it("names a sealed drop by its school", () => {
        expect(sealedDrop("fire")).toBe("sealed:fire");
    });

    it("lists the species' schools, all unrevealed on a fresh entry", () => {
        expect(entryScrollSchools("imp", undefined)).toEqual(
            speciesScrollSchools("imp").map((school) => ({ school, revealed: false }))
        );
        expect(entryScrollSchools("imp", { kills: 1, seenDrops: [] })).toEqual([
            { school: "fire", revealed: false },
            { school: "arcane", revealed: false },
        ]);
    });

    it("reveals a school once its seal was looted from the entry", () => {
        expect(
            entryScrollSchools("imp", {
                kills: 2,
                seenDrops: ["coin", "sealed:arcane", "sealed:frost", "scroll"],
            })
        ).toEqual([
            { school: "fire", revealed: false },
            { school: "arcane", revealed: true },
        ]);
    });

    it("gives a miniboss its species' schools, revealed from its own entry", () => {
        expect(
            entryScrollSchools(minibossId("troll"), { kills: 1, seenDrops: ["sealed:earth"] })
        ).toEqual([
            { school: "frost", revealed: false },
            { school: "earth", revealed: true },
        ]);
    });
});

describe("bestiary filter keys", () => {
    it("gives an entry's schools then drops, seen or not", () => {
        expect(entryFilterKeys("imp")).toEqual([
            ...speciesScrollSchools("imp").map((school) => `sealed:${school}`),
            ...entryDrops("imp"),
        ]);
    });

    it("lists every key once, schools first, never hidden drops", () => {
        expect(new Set(BESTIARY_FILTER_KEYS).size).toBe(BESTIARY_FILTER_KEYS.length);
        const firstDrop = BESTIARY_FILTER_KEYS.findIndex((key) => !key.startsWith("sealed:"));
        expect(BESTIARY_FILTER_KEYS.slice(firstDrop).some((k) => k.startsWith("sealed:"))).toBe(
            false
        );
        expect(BESTIARY_FILTER_KEYS.some((key) => HIDDEN_DROPS.has(key))).toBe(false);
        expect(BESTIARY_FILTER_KEYS).toContain("orc-tooth");
    });

    it("groups each biome's creatures then their minibosses", () => {
        const forest = BESTIARY_BIOMES.find(({ biome }) => biome === "forest")!;
        expect(forest.ids).toContain("imp");
        expect(forest.ids).toContain("miniboss:imp");
        // Every creature but the boss has a miniboss after it.
        expect(forest.ids.findIndex(isMiniboss)).toBe((forest.ids.length + 1) / 2);
    });

    it("reads a school from a sealed key", () => {
        expect(sealedSchool("sealed:frost")).toBe("frost");
        expect(sealedSchool("sealed:nope")).toBeNull();
        expect(sealedSchool("bone")).toBeNull();
    });
});
