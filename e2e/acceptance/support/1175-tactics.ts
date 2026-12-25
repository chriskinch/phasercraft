import type { Page } from "@playwright/test";
import type { Point } from "./combat";
import "./1175";

// Domain helpers for pack focus and break off (#1175, combat epic #1167).
//
// Extends the shared Combat lab API (`window.__combatLab`, God mode only, see
// ./combat) beside ./1175 (alert, leash, Spawn pack) and ./roles. Names are
// distinct from every other combat spec's additions, since all live on one
// object. Build PRs implement them; these helpers and the specs that use them
// do not change.

declare module "./combat" {
    interface CombatLabApi {
        /**
         * Summons one of the player's minions at `at`, standing still and
         * fighting nothing, with `healthShare` (0-1) of its max health left. Lab
         * minions have so much health that no pack can kill one mid-spec.
         * Returns its id.
         */
        summonMinion(options: { at: Point; healthShare: number }): number;
        /**
         * Who the enemy is fighting: "player", the id of one of the player's
         * minions, or null when it fights no one.
         */
        targetOf(enemyId: number): "player" | number | null;
        /** True while the enemy is breaking off: backing away to heal its nerve. */
        breakingOff(enemyId: number): boolean;
    }
}

export const summonMinion = (
    page: Page,
    options: { at: Point; healthShare: number }
): Promise<number> => page.evaluate((o) => window.__combatLab!.summonMinion(o), options);

export const targetOf = (page: Page, enemyId: number): Promise<"player" | number | null> =>
    page.evaluate((i) => window.__combatLab!.targetOf(i), enemyId);

export const breakingOff = (page: Page, enemyId: number): Promise<boolean> =>
    page.evaluate((i) => window.__combatLab!.breakingOff(i), enemyId);

/** Keeps the player at full health for the rest of the spec (from ./roles). */
export const keepPlayerAlive = (page: Page): Promise<void> =>
    page.evaluate(() => window.__combatLab!.keepPlayerAlive());

/** The centre of a set of points. */
export const centre = (points: Point[]): Point => ({
    x: points.reduce((s, p) => s + p.x, 0) / points.length,
    y: points.reduce((s, p) => s + p.y, 0) / points.length,
});

/** The point `share` of the way from `a` to `b`, nudged `side` px off the line. */
export function between(a: Point, b: Point, share: number, side = 0): Point {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const d = Math.hypot(dx, dy) || 1;
    return { x: a.x + dx * share - (dy / d) * side, y: a.y + dy * share + (dx / d) * side };
}
