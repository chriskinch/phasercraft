import enemyTypes from "@config/enemies";
import type { EnemyConfig, EnemyType } from "@/types/game";
import { BESTIARY_CREATURES } from "./bestiaryAnimations";

// Creature size rule (#631): a creature looks bigger by drawing its sprite
// larger (`Enemy.scaleSprite`, grown up from its feet) — never its body,
// hitbox, health bar or level label, which every creature shares (a sprite
// drawn past 2× lifts the bar and label clear of it: `hudLift`). The baked
// bestiary art (#621) fills only the lower half of its 24×32 cell, so every
// bestiary creature draws at BESTIARY_SPRITE_SCALE unless config/enemies/ sets
// its own `sprite_scale` (whole numbers only, so pixel edges stay sharp:
// gel-slime and golem use 3). Legacy creatures draw at 1. Enforced by
// creatureSize.test.ts.
export const BESTIARY_SPRITE_SCALE = 2;

// The tallest baked bestiary art (the golem's), in source pixels. At
// BESTIARY_SPRITE_SCALE it just clears the health bar; drawn larger, its top
// grows past the bar by this much per extra step of scale.
export const BESTIARY_ART_HEIGHT = 20;

/**
 * How far up a creature drawn at `scale` lifts its health bar and level label
 * so its sprite never covers them: 0 up to BESTIARY_SPRITE_SCALE (every
 * HUD keeps the shared offsets), then the art's growth past that.
 */
export function hudLift(scale: number): number {
    return Math.max(0, BESTIARY_ART_HEIGHT * (scale - BESTIARY_SPRITE_SCALE));
}

const BESTIARY = new Set<string>(BESTIARY_CREATURES);

export const isBestiaryCreature = (id: string): boolean => BESTIARY.has(id);

/** How many times over `id`'s sprite (only) is drawn. */
export function spriteScale(id: EnemyType): number {
    const own = (enemyTypes[id] as EnemyConfig).sprite_scale;
    if (own !== undefined) return own;
    return isBestiaryCreature(id) ? BESTIARY_SPRITE_SCALE : 1;
}
