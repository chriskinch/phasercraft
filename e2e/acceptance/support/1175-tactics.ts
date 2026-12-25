import type { Page } from "@playwright/test";
import "./1175";

// Domain helpers for pack break off (#1175, combat epic #1167).
//
// Extends the shared Combat lab API (`window.__combatLab`, God mode only, see
// ./combat) beside ./1175 (alert, leash, Spawn pack) and ./roles. Names are
// distinct from every other combat spec's additions, since all live on one
// object. Build PRs implement them; these helpers and the specs that use them
// do not change.

declare module "./combat" {
    interface CombatLabApi {
        /** True while the enemy is breaking off: backing off behind its pack. */
        breakingOff(enemyId: number): boolean;
    }
}

export const breakingOff = (page: Page, enemyId: number): Promise<boolean> =>
    page.evaluate((i) => window.__combatLab!.breakingOff(i), enemyId);

/** Keeps the player at full health for the rest of the spec (from ./roles). */
export const keepPlayerAlive = (page: Page): Promise<void> =>
    page.evaluate(() => window.__combatLab!.keepPlayerAlive());
