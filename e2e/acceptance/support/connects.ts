import type { Page } from "@playwright/test";
import type { Point } from "./combat";

// Domain helpers for how telegraphed moves connect (#1223, combat epic #1167).
//
// Extends the shared Combat lab API (`window.__combatLab`, see ./combat) by
// interface merging, as ./telegraph does. Build PRs implement these members;
// these helpers and the specs that use them do not change.

/** How a signature move reaches the player. */
export type Connects = "body" | "weapon" | "projectile" | "lob" | "area";

/** A signature-move projectile or lob in flight. */
export interface MoveShot extends Point {
    /** Id of the enemy that launched it. */
    enemy: number;
}

declare module "./combat" {
    interface CombatLabApi {
        /** Drops a solid obstacle (blocks walking, charges and projectiles) centred on `at`. */
        placeObstacle(at: Point): void;
        /**
         * Spawns a lab caster `distance` px east of the player, aimed at the
         * player, whose one signature move connects as `connects` (a 0.8s
         * windup; weapon: reach around itself; projectile: a line at the
         * player; lob and area: a circle on the player). Returns its id.
         */
        spawnCaster(connects: Connects, distance: number): number;
        /** Signature-move projectiles and lobs in flight now. */
        moveShots(): MoveShot[];
    }
}

export const placeObstacle = (page: Page, at: Point): Promise<void> =>
    page.evaluate((p) => window.__combatLab!.placeObstacle(p), at);

export const spawnCaster = (page: Page, connects: Connects, distance: number): Promise<number> =>
    page.evaluate(([c, d]) => window.__combatLab!.spawnCaster(c, d), [connects, distance] as const);

export const moveShots = (page: Page): Promise<MoveShot[]> =>
    page.evaluate(() => window.__combatLab!.moveShots());

/** Waits until enemy `id` has a shot in flight. */
export async function waitForShot(page: Page, id: number, timeout = 5_000): Promise<void> {
    await page.waitForFunction(
        (i) => window.__combatLab!.moveShots().some((s) => s.enemy === i),
        id,
        { polling: 16, timeout }
    );
}

/** Waits until enemy `id` has no shot in flight. */
export async function waitForShotGone(page: Page, id: number, timeout = 5_000): Promise<void> {
    await page.waitForFunction(
        (i) => !window.__combatLab!.moveShots().some((s) => s.enemy === i),
        id,
        { polling: 16, timeout }
    );
}
