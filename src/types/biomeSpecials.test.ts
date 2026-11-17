// @vitest-environment node
import { describe, it, expect } from "vitest";
import enemyTypes from "@config/enemies.json";
import {
    BIOME_SPECIAL_DROP_RATE,
    BIOME_SPECIAL_SOURCES,
    SPECIAL_DROP_POOL,
    isSlottableSpecial,
    specialById,
    type BiomeSpecialId,
    type EnemyConfig,
    type EnemyType,
} from "@/types/game";

// Biome specials (#635): one per biome, a Blacksmith modifier with one bonus,
// in the random special pool, and pinned to its biome's summoner.
const ids = Object.keys(BIOME_SPECIAL_SOURCES) as BiomeSpecialId[];

describe("biome specials", () => {
    it("ships one per biome", () => {
        expect(ids.sort()).toEqual(["elder-spore", "infernal-brand", "lich-phylactery"]);
    });

    it.each(ids)("%s is a slottable special in the random pool", (id) => {
        const special = specialById(id);
        expect(special).toBeDefined();
        expect(isSlottableSpecial(special!)).toBe(true);
        expect(SPECIAL_DROP_POOL.map((s) => s.id)).toContain(id);
    });

    it.each(ids)("%s drops from its summoner by name", (id) => {
        const { species } = BIOME_SPECIAL_SOURCES[id];
        const table = (enemyTypes[species as EnemyType] as EnemyConfig).loot_table;
        expect(table).toContainEqual({ name: id, rate: BIOME_SPECIAL_DROP_RATE, bonus: 0 });
    });

    it("drops from no other species by name", () => {
        for (const [species, config] of Object.entries(enemyTypes)) {
            for (const { name } of (config as EnemyConfig).loot_table) {
                if (!ids.includes(name as BiomeSpecialId)) continue;
                expect(BIOME_SPECIAL_SOURCES[name as BiomeSpecialId].species).toBe(species);
            }
        }
    });

    it("keeps the Soul Prism out of the random pool", () => {
        expect(SPECIAL_DROP_POOL.map((s) => s.id)).not.toContain("soul-prism");
    });
});
