import { promoteToMiniboss } from "@config/area";
import { rollLoot } from "@entities/Loot/dropLoot";
import { LEVEL_PER_MULTIPLIER, speciesLevelFactor } from "@helpers/difficulty";
import type { SpeciesThreatStats } from "@helpers/difficulty";
import type { WalkabilityGrid } from "@helpers/walkability";
import type { BiomeId } from "@/scenes/biomes/biomes";
import type { EnemyType } from "@/types/game";

// Biome bosses (#1156, goals spec "Biome bosses"): one boss per biome, in an
// arena at the biome's far edge, at the level its band ends. Pure rules, no
// Phaser: BossArena and BiomeBoss apply them in the scene. How each boss
// fights (moves, adds, phase transitions) is the combat epic's (#1177).

/** The God-mode "Go to boss" start (scene config `poi`): arrive inside the arena. */
export const BOSS_ARENA_POI = "boss-arena";

/** The level each biome's boss shows: its band's end, not distance-scaled. */
export const BOSS_LEVEL: Record<BiomeId, number> = { forest: 20, desert: 35, tundra: 50 };

/** The arena's radius, in map tiles. Sealed, the player can't leave it. */
export const ARENA_RADIUS_TILES = 6;

/**
 * Half the side, in tiles, of the open square an arena needs around its
 * centre: every tile in it spawnable, so the sealed ring holds no tree or wall.
 */
export const ARENA_CLEARANCE_TILES = 7;

/** Phase thresholds (goals spec D9): 100–66% is phase 1, 66–33% phase 2, below 33% phase 3. */
export const PHASE_THRESHOLDS = [2 / 3, 1 / 3] as const;

/** Times the miniboss table is rolled on every boss kill. */
export const BOSS_LOOT_ROLLS = 3;

/** Dropped on every boss kill whatever the rolls gave. */
export const BOSS_GUARANTEED_DROPS = ["scroll", "passive", "schematic"] as const;

/** The fight phase, 1–3, at `fraction` (0–1) of the boss's health. */
export function bossPhase(fraction: number): 1 | 2 | 3 {
    if (fraction > PHASE_THRESHOLDS[0]) return 1;
    if (fraction > PHASE_THRESHOLDS[1]) return 2;
    return 3;
}

/**
 * The stat multiplier that makes a creature with `stats` show `level` on its
 * health bar (the inverse of difficultyLevel), so a boss's health and damage
 * follow its fixed level, not where it stands.
 */
export function bossDifficulty(level: number, stats: SpeciesThreatStats): number {
    return level / (LEVEL_PER_MULTIPLIER * speciesLevelFactor(stats));
}

/**
 * Everything one boss kill drops: its miniboss table rolled BOSS_LOOT_ROLLS
 * times, plus any of BOSS_GUARANTEED_DROPS the rolls missed.
 */
export function rollBossLoot(species: EnemyType, random: () => number = Math.random): string[] {
    const table = promoteToMiniboss(species).loot_table;
    const drops: string[] = [];
    for (let i = 0; i < BOSS_LOOT_ROLLS; i++) drops.push(...rollLoot(table, random));
    for (const name of BOSS_GUARANTEED_DROPS) if (!drops.includes(name)) drops.push(name);
    return drops;
}

export interface Point {
    x: number;
    y: number;
}

/** How far out an arena must sit, as a fraction of the farthest walkable distance. */
export const ARENA_MIN_DEPTH = 0.9;

/**
 * The arena's centre, in world px, for a map with no authored `boss-arena`
 * zone: the spawnable tile farthest from `start` whose (2 × c + 1)-tile
 * square is all spawnable, for the largest c up to `clearance` that still
 * sits at least ARENA_MIN_DEPTH of the way out. Cluttered far edges settle
 * for less room rather than an arena near the start. Null on a map with no
 * spawnable tile.
 */
export function findArena(
    grid: WalkabilityGrid,
    start: Point,
    clearance = ARENA_CLEARANCE_TILES
): Point | null {
    const { width, height, tileWidth, tileHeight, spawnable } = grid;
    // Summed-area table of spawnable tiles: any square's count in O(1).
    const sums = new Int32Array((width + 1) * (height + 1));
    for (let y = 0; y < height; y++) {
        let row = 0;
        for (let x = 0; x < width; x++) {
            row += spawnable[y * width + x] ? 1 : 0;
            sums[(y + 1) * (width + 1) + x + 1] = sums[y * (width + 1) + x + 1]! + row;
        }
    }
    const count = (x0: number, y0: number, x1: number, y1: number) =>
        sums[y1 * (width + 1) + x1]! -
        sums[y0 * (width + 1) + x1]! -
        sums[y1 * (width + 1) + x0]! +
        sums[y0 * (width + 1) + x0]!;

    const farthest = (c: number): { point: Point; distance: number } | null => {
        const side = 2 * c + 1;
        let best: { point: Point; distance: number } | null = null;
        for (let y = c; y < height - c; y++) {
            for (let x = c; x < width - c; x++) {
                if (!spawnable[y * width + x]) continue;
                if (count(x - c, y - c, x + c + 1, y + c + 1) !== side * side) continue;
                const point = { x: (x + 0.5) * tileWidth, y: (y + 0.5) * tileHeight };
                const distance = Math.hypot(point.x - start.x, point.y - start.y);
                if (!best || distance > best.distance) best = { point, distance };
            }
        }
        return best;
    };

    const edge = farthest(0);
    if (!edge) return null;
    for (let c = clearance; c > 0; c--) {
        const best = farthest(c);
        if (best && best.distance >= ARENA_MIN_DEPTH * edge.distance) return best.point;
    }
    return edge.point;
}
