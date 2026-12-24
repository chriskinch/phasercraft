import type { Page } from "@playwright/test";
import type { CombatLabApi, Point } from "./combat";

// Domain helpers for pack tactics (#1175, combat epic #1167): pack alert,
// leash, and the Combat lab's Spawn pack tool.
//
// Builds on the shared Combat lab seam (`window.__combatLab`, God mode only)
// from ./combat, adding what pack specs need. Build PRs implement `PackLabApi`
// on the same object; these helpers and the specs that use them do not change.

/**
 * What an enemy is doing, as pack specs see it:
 * - `idle`: asleep: standing or wandering near its spawn, not fighting.
 * - `engaged`: fighting the player (chasing, circling or attacking).
 * - `leashing`: gave up and is walking back to its spawn.
 */
export type EnemyMood = "idle" | "engaged" | "leashing";

export interface EnemyView extends Point {
    id: string;
    species: string;
    miniboss: boolean;
    /** The pack it spawned with; null for an enemy in no pack. */
    pack: string | null;
    /** Where it spawned: the point it leashes back to. */
    home: Point;
    health: number;
    maxHealth: number;
    mood: EnemyMood;
    /** Game time (s) it last became engaged; null if it never has. */
    engagedAt: number | null;
}

export interface PackLabApi extends CombatLabApi {
    /** Game time in seconds (the scene clock). */
    now(): number;
    /** True while the playtest sandbox slot (#1151) is in use. */
    sandbox(): boolean;
    /**
     * The Spawn pack tool: spawns a pack of `size` of `species` (or a mixed
     * pack of the area's species) centred `distance` px from the player,
     * asleep. Starts the sandbox if it isn't running. Returns the members' ids.
     */
    spawnPack(options: { species: string | "mixed"; size: number; distance: number }): string[];
    /** Spawns one enemy at `at`, asleep and in no pack; returns its id. */
    spawnEnemy(options: { species: string; at: Point; miniboss?: boolean }): string;
    enemy(id: string): EnemyView;
    /** Moves the player to `at` (no dash, no walking). */
    placePlayer(at: Point): void;
    /** Moves an idle enemy to `at`, which becomes its spawn point. */
    moveEnemy(id: string, to: Point): void;
    /**
     * Drags an engaged enemy `distance` px from its spawn, as if it had chased
     * the player there, with the player 100px beyond it. Its spawn stays put.
     */
    dragEnemy(id: string, distance: number): void;
    /**
     * The player hits the enemy for `share` (0-1) of its max health. Returns
     * the game time (s) of the hit.
     */
    hitEnemy(id: string, share: number): number;
}

export const now = (page: Page): Promise<number> =>
    page.evaluate(() => (window.__combatLab as PackLabApi).now());

export const sandbox = (page: Page): Promise<boolean> =>
    page.evaluate(() => (window.__combatLab as PackLabApi).sandbox());

export const spawnPack = (
    page: Page,
    options: { species: string | "mixed"; size: number; distance: number }
): Promise<string[]> =>
    page.evaluate((o) => (window.__combatLab as PackLabApi).spawnPack(o), options);

export const spawnEnemy = (
    page: Page,
    options: { species: string; at: Point; miniboss?: boolean }
): Promise<string> =>
    page.evaluate((o) => (window.__combatLab as PackLabApi).spawnEnemy(o), options);

export const enemy = (page: Page, id: string): Promise<EnemyView> =>
    page.evaluate((i) => (window.__combatLab as PackLabApi).enemy(i), id);

export const enemiesById = (page: Page, ids: string[]): Promise<EnemyView[]> =>
    page.evaluate((list) => list.map((i) => (window.__combatLab as PackLabApi).enemy(i)), ids);

export const placePlayer = (page: Page, at: Point): Promise<void> =>
    page.evaluate((p) => (window.__combatLab as PackLabApi).placePlayer(p), at);

export const moveEnemy = (page: Page, id: string, to: Point): Promise<void> =>
    page.evaluate(([i, p]) => (window.__combatLab as PackLabApi).moveEnemy(i, p), [
        id,
        to,
    ] as const);

export const dragEnemy = (page: Page, id: string, distance: number): Promise<void> =>
    page.evaluate(([i, d]) => (window.__combatLab as PackLabApi).dragEnemy(i, d), [
        id,
        distance,
    ] as const);

export const hitEnemy = (page: Page, id: string, share: number): Promise<number> =>
    page.evaluate(([i, s]) => (window.__combatLab as PackLabApi).hitEnemy(i, s), [
        id,
        share,
    ] as const);

/**
 * Keeps the player `gap` px from the enemy, on the side toward its spawn, for
 * `seconds`: close enough that it keeps chasing, too far for it to hit. Neither
 * side lands a hit meanwhile.
 */
export async function holdOff(page: Page, id: string, gap: number, seconds: number): Promise<void> {
    const end = Date.now() + seconds * 1000;
    while (Date.now() < end) {
        await page.evaluate(
            ([i, g]) => {
                const api = window.__combatLab as PackLabApi;
                const e = api.enemy(i);
                const dx = e.home.x - e.x;
                const dy = e.home.y - e.y;
                const d = Math.hypot(dx, dy);
                // At its spawn already: step off to one side.
                const [ux, uy] = d < 1 ? [1, 0] : [dx / d, dy / d];
                api.placePlayer({ x: e.x + ux * g, y: e.y + uy * g });
            },
            [id, gap] as const
        );
        await page.waitForTimeout(150);
    }
}
