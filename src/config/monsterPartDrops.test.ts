import { describe, it, expect } from "vitest";
import enemyTypes from "@config/enemies.json";
import { BIOMES } from "@/scenes/biomes/biomes";
import { spriteScale } from "./creatureSize";
import { MONSTER_PART_SOURCES, type EnemyConfig, type EnemyType } from "@/types/game";

// Bestiary waves (#631–#633): each shipped new species drops its signature
// part and spawns in its biome. Species not yet in enemies.json are skipped,
// so the later waves extend this by adding data only.
const shipped = Object.entries(MONSTER_PART_SOURCES).filter(([, { species }]) =>
    Object.hasOwn(enemyTypes, species)
);

describe("monster-part species", () => {
    it.each(shipped)("%s drops from its species' loot table", (part, { species }) => {
        const config = enemyTypes[species as EnemyType] as EnemyConfig;
        expect(config.loot_table.map(({ name }) => name)).toContain(part);
    });

    it.each(shipped)("%s's species has its part's tier", (_part, { species, tier }) => {
        expect((enemyTypes[species as EnemyType] as EnemyConfig).tier).toBe(tier);
    });

    it.each(shipped)("%s's species spawns in a biome", (_part, { species }) => {
        const pools = Object.values(BIOMES).flatMap(({ enemies }) => enemies);
        expect(pools).toContain(species);
    });
});

describe("forest wave (#631)", () => {
    it("adds all five forest species to the forest pool", () => {
        expect(BIOMES.forest.enemies).toEqual(
            expect.arrayContaining(["fungant", "gnome", "boar", "fairy", "fungiant"])
        );
    });

    it.each(["fungant", "gnome", "boar", "fairy", "fungiant"] as const)(
        "draws %s's sprite at double size",
        (id) => expect(spriteScale(id)).toBe(2)
    );
});

describe("desert wave (#632)", () => {
    const desert = ["bandit", "orc", "bog-horror", "devil", "dinosaur"] as const;

    it("adds all five desert species to the desert pool", () => {
        expect(BIOMES.desert.enemies).toEqual(expect.arrayContaining([...desert]));
    });

    it.each(desert)("draws %s's sprite at double size", (id) => expect(spriteScale(id)).toBe(2));
});
