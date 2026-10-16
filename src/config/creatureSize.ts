import enemyTypes from "@config/enemies.json";
import type { EnemyConfig, EnemyType } from "@/types/game";
import { BESTIARY_CREATURES } from "./bestiaryAnimations";

// Creature size rule (#631): a creature looks bigger by drawing its sprite
// larger (`Enemy.scaleSprite`, grown up from its feet) — never its body,
// hitbox, health bar or level label, which every creature shares. The baked
// bestiary art (#621) fills only the lower half of its 24×32 cell, so every
// bestiary creature draws at BESTIARY_SPRITE_SCALE unless enemies.json sets
// its own `sprite_scale`. Legacy creatures draw at 1. Enforced by
// creatureSize.test.ts.
export const BESTIARY_SPRITE_SCALE = 2;

const BESTIARY = new Set<string>(BESTIARY_CREATURES);

export const isBestiaryCreature = (id: string): boolean => BESTIARY.has(id);

/** How many times over `id`'s sprite (only) is drawn. */
export function spriteScale(id: EnemyType): number {
    const own = (enemyTypes[id] as EnemyConfig).sprite_scale;
    if (own !== undefined) return own;
    return isBestiaryCreature(id) ? BESTIARY_SPRITE_SCALE : 1;
}
