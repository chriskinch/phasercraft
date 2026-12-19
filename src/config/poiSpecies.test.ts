// @vitest-environment node
import { describe, it, expect } from "vitest";
import enemyTypes from "@config/enemies";
import { BIOMES } from "@/scenes/biomes/biomes";
import { BESTIARY_SPECIES, entryBiomes } from "@/lib/bestiary";
import { BESTIARY_CREATURES } from "./bestiaryAnimations";
import { spriteScale } from "./creatureSize";
import type { EnemyConfig } from "@/types/game";

// Forest POI species (#1098, epic #1107): spawned only by POI anchor packs.
const POI_SPECIES = ["golem", "ogre"] as const;

describe("forest POI species (#1098)", () => {
    it.each(POI_SPECIES)("%s is a forest POI species, not in any random spawn pool", (id) => {
        expect(BIOMES.forest.poiEnemies).toContain(id);
        for (const biome of Object.values(BIOMES)) expect(biome.enemies).not.toContain(id);
    });

    it.each(POI_SPECIES)("%s has a bestiary sheet and page under the forest", (id) => {
        expect(BESTIARY_CREATURES).toContain(id);
        expect(BESTIARY_SPECIES).toContain(id);
        expect(entryBiomes(id)).toEqual(["forest"]);
    });

    it.each(POI_SPECIES)("%s is melee, with scroll schools", (id) => {
        const config = enemyTypes[id] as EnemyConfig;
        expect(config.type).toBe("Melee");
        expect(config.scroll_schools?.length).toBeGreaterThan(0);
    });

    it("draws the ogre at double size", () => {
        expect(spriteScale("ogre")).toBe(2);
    });

    it("draws the golem at 3× (next whole-number step up, keeps pixels sharp)", () => {
        expect(spriteScale("golem")).toBe(3);
    });

    it("makes the golem the tank and the ogre the heavy hitter", () => {
        const golem = enemyTypes.golem as EnemyConfig;
        const ogre = enemyTypes.ogre as EnemyConfig;
        expect(golem.health_max).toBeGreaterThan(ogre.health_max);
        expect(golem.speed).toBeLessThan(ogre.speed);
        expect(ogre.damage).toBeGreaterThan(golem.damage);
    });
});
