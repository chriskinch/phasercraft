import type { Page } from "@playwright/test";
import type { Point } from "./combat";

// Domain helpers for pack tactics (#1175, combat epic #1167): pack alert,
// leash, and the Combat lab's Spawn pack tool.
//
// Extends the shared Combat lab API (`window.__combatLab`, God mode only, see
// ./combat) with what pack specs need. Names are distinct from the other combat
// specs' additions (telegraph, roles), since all live on one object. Build PRs
// implement them; these helpers and the specs that use them do not change.

/**
 * What an enemy is doing, as pack specs see it:
 * - `idle`: asleep: standing or wandering near its spawn, not fighting.
 * - `engaged`: fighting the player (chasing, circling or attacking).
 * - `leashing`: gave up and is walking back to its spawn.
 */
export type EnemyMood = "idle" | "engaged" | "leashing";

export interface PackMember extends Point {
    id: number;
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

declare module "./combat" {
    interface CombatLabApi {
        /** Game time in seconds (the scene clock). */
        clock(): number;
        /** True while the playtest sandbox slot (#1151) is in use. */
        inSandbox(): boolean;
        /**
         * The Spawn pack tool: spawns a pack of `size` of `species` (or a mixed
         * pack of the area's species) centred `distance` px from the player,
         * asleep. Starts the sandbox if it isn't running. Returns the members' ids.
         */
        spawnPack(options: { species: string | "mixed"; size: number; distance: number }): number[];
        /** Spawns one enemy at `at`, asleep and in no pack; returns its id. */
        spawnLoner(options: { species: string; at: Point; miniboss?: boolean }): number;
        packMember(id: number): PackMember;
        /** Moves the player to `at` (no dash, no walking). */
        movePlayerTo(at: Point): void;
        /** Moves an idle enemy to `at`, which becomes its spawn point. */
        moveSleeper(id: number, to: Point): void;
        /**
         * Drags an engaged enemy `distance` px from its spawn, as if it had chased
         * the player there, with the player 100px beyond it. Its spawn stays put.
         */
        dragEnemy(id: number, distance: number): void;
        /**
         * The player hits the enemy for `share` (0-1) of its max health. Returns
         * the game time (s) of the hit.
         */
        hitEnemy(id: number, share: number): number;
    }
}

export const clock = (page: Page): Promise<number> =>
    page.evaluate(() => window.__combatLab!.clock());

export const inSandbox = (page: Page): Promise<boolean> =>
    page.evaluate(() => window.__combatLab!.inSandbox());

export const spawnPack = (
    page: Page,
    options: { species: string | "mixed"; size: number; distance: number }
): Promise<number[]> => page.evaluate((o) => window.__combatLab!.spawnPack(o), options);

export const spawnLoner = (
    page: Page,
    options: { species: string; at: Point; miniboss?: boolean }
): Promise<number> => page.evaluate((o) => window.__combatLab!.spawnLoner(o), options);

export const packMember = (page: Page, id: number): Promise<PackMember> =>
    page.evaluate((i) => window.__combatLab!.packMember(i), id);

export const packMembers = (page: Page, ids: number[]): Promise<PackMember[]> =>
    page.evaluate((list) => list.map((i) => window.__combatLab!.packMember(i)), ids);

export const movePlayerTo = (page: Page, at: Point): Promise<void> =>
    page.evaluate((p) => window.__combatLab!.movePlayerTo(p), at);

export const moveSleeper = (page: Page, id: number, to: Point): Promise<void> =>
    page.evaluate(([i, p]) => window.__combatLab!.moveSleeper(i, p), [id, to] as const);

export const dragEnemy = (page: Page, id: number, distance: number): Promise<void> =>
    page.evaluate(([i, d]) => window.__combatLab!.dragEnemy(i, d), [id, distance] as const);

export const hitEnemy = (page: Page, id: number, share: number): Promise<number> =>
    page.evaluate(([i, s]) => window.__combatLab!.hitEnemy(i, s), [id, share] as const);

/**
 * Keeps the player `gap` px from the enemy, on the side toward its spawn, for
 * `seconds`: close enough that it keeps chasing, too far for it to hit. Neither
 * side lands a hit meanwhile.
 */
export async function holdOff(page: Page, id: number, gap: number, seconds: number): Promise<void> {
    const end = Date.now() + seconds * 1000;
    while (Date.now() < end) {
        await page.evaluate(
            ([i, g]) => {
                const api = window.__combatLab!;
                const e = api.packMember(i);
                const dx = e.home.x - e.x;
                const dy = e.home.y - e.y;
                const d = Math.hypot(dx, dy);
                // At its spawn already: step off to one side.
                const [ux, uy] = d < 1 ? [1, 0] : [dx / d, dy / d];
                api.movePlayerTo({ x: e.x + ux * g, y: e.y + uy * g });
            },
            [id, gap] as const
        );
        await page.waitForTimeout(150);
    }
}
