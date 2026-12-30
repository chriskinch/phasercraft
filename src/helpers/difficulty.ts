// Distance difficulty (#596, #1153). Pure maths, no Phaser: how far from the
// player's start a point is, as a fraction of the furthest anyone can walk on
// that map; levelBands turns that into an area level and stat multiplier.

import { levelForMultiplier } from "./levelBands";
import type { Point } from "./spawnGeometry";
import type { WalkabilityGrid } from "./walkability";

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

/**
 * The centre of the spawnable tile whose distance from `start` is closest to
 * `distance` (God-mode "Go to Area Lv", #1152). Null with no spawnable tile.
 */
export function nearestAtDistance(
    grid: WalkabilityGrid,
    start: Point,
    distance: number
): Point | null {
    const { width, height, tileWidth, tileHeight, spawnable } = grid;
    let best: Point | null = null;
    let bestGap = Infinity;
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            if (!spawnable[y * width + x]) continue;
            const cx = (x + 0.5) * tileWidth;
            const cy = (y + 0.5) * tileHeight;
            const gap = Math.abs(Math.hypot(cx - start.x, cy - start.y) - distance);
            if (gap < bestGap) {
                bestGap = gap;
                best = { x: cx, y: cy };
            }
        }
    }
    return best;
}

/** How far out `point` is, from 0 at `start` to 1 at `maxDistance` (clamped). */
export function distanceFraction(point: Point, start: Point, maxDistance: number): number {
    if (maxDistance <= 0) return 0;
    const d = Math.hypot(point.x - start.x, point.y - start.y);
    return Math.min(d / maxDistance, 1);
}

/**
 * The level shown on an enemy's health bar: the area level its stat
 * multiplier stands for (levelBands, #1153), never below 1. Every species at a
 * spot shows the same level; how dangerous a species is shows in its stats,
 * so XP falloff and the player read one number.
 */
export function difficultyLevel(multiplier: number): number {
    return Math.max(1, Math.round(levelForMultiplier(multiplier)));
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
