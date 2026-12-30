// Per-biome level bands (#1153, goals epic #1150). Pure maths, no Phaser.
//
// Player level and enemy level mean the same thing: a biome's area level runs
// across its own band from entrance to far edge, and a creature's stats derive
// from that level. Numbers are first targets from the progression sim
// (docs/progression.md); final values come from the maintainer's playtest.

import type { BiomeId } from "@/scenes/biomes/biomes";

/** Area level at each biome's entrance and far edge. Bands overlap (spec D2). */
export const LEVEL_BANDS: Record<BiomeId, readonly [start: number, end: number]> = {
    forest: [1, 20],
    desert: [15, 35],
    tundra: [30, 50],
};

/** The area level at `fraction` (0 entrance → 1 far edge) of `biome`'s band. */
export function areaLevel(biome: BiomeId, fraction: number): number {
    const [start, end] = LEVEL_BANDS[biome];
    const f = Math.min(1, Math.max(0, fraction));
    return start + (end - start) * f;
}

/** Where (0 entrance → 1 far edge) `level` falls in `biome`'s band, clamped. */
export function fractionForLevel(biome: BiomeId, level: number): number {
    const [start, end] = LEVEL_BANDS[biome];
    return Math.min(1, Math.max(0, (level - start) / (end - start)));
}

// Stat multiplier gained per area level past 1. A Lv 1 creature has its
// species' base stats; each level adds this share of them.
export const STAT_GROWTH_PER_LEVEL = 0.4;

/** The stat multiplier for an average creature at `level`: 1 at Lv 1, linear above. */
export function statMultiplierForLevel(level: number): number {
    return 1 + STAT_GROWTH_PER_LEVEL * Math.max(0, level - 1);
}

/** Every species' base health and damage, before level scaling (spec D8: ~10% off). */
export const ENEMY_BASE_SCALE = 0.9;

// XP falloff: full XP from creatures at or above your level, falling evenly to
// none at this many levels below you.
export const XP_FALLOFF_LEVELS = 10;

// Falloff counts the player as at most this level, so the Tundra's far edge
// (Lv 50) keeps paying full XP to levels 50-100 until a later epic adds
// harder ground.
export const XP_FALLOFF_LEVEL_CAP = 50;

/** Share (0-1) of a kill's XP paid to a `playerLevel` player for a `enemyLevel` creature. */
export function xpFalloff(playerLevel: number, enemyLevel: number): number {
    const below = Math.min(playerLevel, XP_FALLOFF_LEVEL_CAP) - enemyLevel;
    if (below <= 0) return 1;
    return Math.max(0, 1 - below / XP_FALLOFF_LEVELS);
}

// XP a kill pays before falloff: max health ÷ XP_HEALTH_DIVISOR, × a level
// factor so higher levels pay proportionally more without starving Lv 1.
export const XP_HEALTH_DIVISOR = 60;
const XP_LEVEL_OFFSET = 20;

/** XP a creature with `health` max health at `level` pays, before falloff. */
export function killXp(health: number, level: number): number {
    const factor = ((level + XP_LEVEL_OFFSET) / (10 + XP_LEVEL_OFFSET)) ** 2;
    return (health / XP_HEALTH_DIVISOR) * factor;
}

/** The area level whose stat multiplier is `multiplier` (inverse of statMultiplierForLevel). */
export function levelForMultiplier(multiplier: number): number {
    return 1 + Math.max(0, multiplier - 1) / STAT_GROWTH_PER_LEVEL;
}

// Loot rarity, passive tiers and chest boosts were tuned on the old distance
// multiplier (1 at the forest start to 6 at the tundra's far edge). They keep
// that range: Lv 1 reads as 1 and Lv 50 as 6, so the boosts don't explode with
// the larger level-derived stat multiplier.
const LOOT_DIFFICULTY_AT_CAP = 6;

/** The loot-boost difficulty for a creature at stat `multiplier`. */
export function lootDifficulty(multiplier: number): number {
    const level = Math.min(levelForMultiplier(multiplier), XP_FALLOFF_LEVEL_CAP);
    return 1 + ((level - 1) * (LOOT_DIFFICULTY_AT_CAP - 1)) / (XP_FALLOFF_LEVEL_CAP - 1);
}
