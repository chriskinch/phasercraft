import { describe, it, expect } from "vitest";
import enemyTypes from "@config/enemies.json";
import type { EnemyConfig, EnemyType } from "@/types/game";
import { BESTIARY_SPRITE_SCALE, isBestiaryCreature, spriteScale } from "./creatureSize";

// The creature size rule (#631, see creatureSize.ts): size is sprite-only.
const species = Object.entries(enemyTypes) as [EnemyType, EnemyConfig][];

describe("creature size", () => {
    it.each(species)("%s never sets the whole-body `scale`", (_id, config) => {
        // `scale` grows the body, hitbox and HUD too; only split children use it,
        // and they get it from the split ability, not enemies.json.
        expect(config).not.toHaveProperty("scale");
    });

    it.each(species)("%s draws its sprite at a positive scale", (id) => {
        expect(spriteScale(id)).toBeGreaterThan(0);
    });

    it.each(species.filter(([id]) => !isBestiaryCreature(id)))(
        "legacy %s keeps its sprite at 1×",
        (id, config) => {
            expect(config).not.toHaveProperty("sprite_scale");
            expect(spriteScale(id)).toBe(1);
        }
    );

    it.each(species.filter(([id, config]) => isBestiaryCreature(id) && !config.sprite_scale))(
        "bestiary %s defaults to the bestiary sprite scale",
        (id) => expect(spriteScale(id)).toBe(BESTIARY_SPRITE_SCALE)
    );

    it("is 2× for bestiary art by default", () => {
        expect(BESTIARY_SPRITE_SCALE).toBe(2);
    });
});
