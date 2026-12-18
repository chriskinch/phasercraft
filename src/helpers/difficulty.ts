// Distance × biome difficulty (#596). Pure maths, no Phaser: how far from the
// player's start a point is, as a fraction of the furthest anyone can walk on
// that map, and what multiplier and level that works out to.

import type { Point } from "./spawnGeometry";
import type { WalkabilityGrid } from "./walkability";

// The displayed level is the multiplier × this × the species' threat factor
// (speciesLevelFactor), rounded: an average forest creature is Lv 5 at the
// forest start and Lv 15 at its far edge.
export const LEVEL_PER_MULTIPLIER = 5;

// Threat (speciesPower) of an average forest creature: the geometric mean over
// the forest pool, which reads as threat factor 1. Kept in step with
// config/enemies/ by difficulty.test.ts.
export const REFERENCE_SPECIES_POWER = 46;

/**
 * Straight-line distance, in world px, from `start` to the centre of the
 * furthest spawnable tile: the most "far out" a spawn on this map can be.
 */
export function maxSpawnableDistance(grid: WalkabilityGrid, start: Point): number {
    const { width, height, tileWidth, tileHeight, spawnable } = grid;
    let max = 0;
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            if (!spawnable[y * width + x]) continue;
            const d = Math.hypot((x + 0.5) * tileWidth - start.x, (y + 0.5) * tileHeight - start.y);
            if (d > max) max = d;
        }
    }
    return max;
}

/** How far out `point` is, from 0 at `start` to 1 at `maxDistance` (clamped). */
export function distanceFraction(point: Point, start: Point, maxDistance: number): number {
    if (maxDistance <= 0) return 0;
    const d = Math.hypot(point.x - start.x, point.y - start.y);
    return Math.min(d / maxDistance, 1);
}

/**
 * The stat multiplier at `fraction` of the way out: the biome's own factor at
 * the start, rising linearly to biome × `maxMultiplier` at the far edge.
 */
export function difficultyMultiplier(
    biomeFactor: number,
    fraction: number,
    maxMultiplier: number
): number {
    return biomeFactor * (1 + (maxMultiplier - 1) * fraction);
}

export interface DifficultyContext {
    // Where the player entered the area, and how far the furthest spawnable
    // tile is from there (see maxSpawnableDistance).
    start: Point;
    maxDistance: number;
    biomeFactor: number;
    maxMultiplier: number;
}

/**
 * The difficulty at `point`: the stat `multiplier`, and the distance
 * `fraction` (0 at the start, 1 at the far edge) that later systems — loot
 * rarity, species and pack weighting — read as "how far out".
 */
export function difficultyAt(
    point: Point,
    context: DifficultyContext
): { multiplier: number; fraction: number } {
    const fraction = distanceFraction(point, context.start, context.maxDistance);
    return {
        multiplier: difficultyMultiplier(context.biomeFactor, fraction, context.maxMultiplier),
        fraction,
    };
}

export interface SpeciesThreatStats {
    health_max: number;
    damage: number;
    // Seconds between attacks.
    attack_speed: number;
}

/**
 * A species' threat before difficulty: √(max health × damage per second),
 * the geometric mean of how long it lasts and how hard it hits.
 */
export function speciesPower({ health_max, damage, attack_speed }: SpeciesThreatStats): number {
    if (attack_speed <= 0) return 0;
    return Math.sqrt((health_max * damage) / attack_speed);
}

/**
 * How much a species' threat moves its level: √ of its power against the
 * forest average, so a creature twice as dangerous reads ~1.4× the level and
 * the label stays readable across the roster.
 */
export function speciesLevelFactor(stats: SpeciesThreatStats): number {
    return Math.sqrt(speciesPower(stats) / REFERENCE_SPECIES_POWER);
}

/**
 * The level shown on an enemy's health bar: difficulty × its species' threat
 * factor (pass the factor, or the unscaled stats), never below 1.
 */
export function difficultyLevel(
    multiplier: number,
    species: number | SpeciesThreatStats = 1
): number {
    const factor = typeof species === "number" ? species : speciesLevelFactor(species);
    return Math.max(1, Math.round(multiplier * LEVEL_PER_MULTIPLIER * factor));
}

/**
 * Health and damage scaled by `multiplier`, rounded to whole points; at 1 they
 * are returned unchanged. Healing is a fraction of max health, so it scales
 * with the health it restores and needs nothing here. A flat health regen
 * value (#633) scales with the health it restores.
 */
export function applyDifficulty<
    S extends { damage: number; health_max: number; health_regen_value?: number },
>(stats: S, multiplier: number): S {
    const scaled: S = {
        ...stats,
        damage: Math.round(stats.damage * multiplier),
        health_max: Math.round(stats.health_max * multiplier),
    };
    if (stats.health_regen_value !== undefined)
        scaled.health_regen_value = Math.round(stats.health_regen_value * multiplier);
    return scaled;
}
