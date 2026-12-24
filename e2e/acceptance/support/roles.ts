import type { Page } from "@playwright/test";
import { distance, type Point } from "./combat";

// Domain helpers for acceptance specs about enemy roles and surround (#1174).
//
// Extends the Combat lab's in-page API (`window.__combatLab`, God mode only)
// from support/combat.ts with what role specs need. The build PR implements
// these methods; the specs and helpers do not change.

export type Role = "brute" | "skirmisher" | "ranged" | "support";

/** What an enemy is doing now, as the telegraph overlay shows it. */
export type RoleState = "idle" | "chasing" | "holding" | "attacking" | "fleeing" | "winding up";

/** One live enemy, as the Combat lab sees it. */
export interface EnemyView extends Point {
    id: number;
    species: string;
    role: Role;
    state: RoleState;
    /** How close (world px, centre to centre) it must be to hit its target. */
    reach: number;
    /** Who it is fighting now. */
    foe: "player" | "minion" | null;
}

declare module "./combat" {
    interface CombatLabApi {
        /** Spawns `species` at `offset` px from the player, already attacking; returns its id. */
        spawnAt(species: string, offset: Point): number;
        /** The live enemies spawned with spawnAt (so the biome's own spawns never skew a spec). */
        roster(): EnemyView[];
        /** Selects an enemy as the player's target, as clicking it does. */
        targetEnemy(id: number): void;
        /** Summons a minion at `offset` px from the player that taunts every enemy; returns its position. */
        summonTaunter(offset: Point): Point;
        /** Where the taunting minion is now (null once it is gone). */
        taunter(): Point | null;
        /** What the telegraph overlay is drawing: one label per live enemy (empty when off). */
        overlayLabels(): { id: number; role: Role; state: RoleState }[];
        /** Heals the player to full whenever hurt, so a long spec fight can't end in a death. */
        keepPlayerAlive(): void;
    }
}

export const roster = (page: Page): Promise<EnemyView[]> =>
    page.evaluate(() => window.__combatLab!.roster());

/** The player and the lab's enemies, read in the same frame. */
export const fightFrame = (page: Page): Promise<{ me: Point; enemies: EnemyView[] }> =>
    page.evaluate(() => ({
        me: window.__combatLab!.player(),
        enemies: window.__combatLab!.roster(),
    }));

export const spawnAt = (page: Page, species: string, offset: Point): Promise<number> =>
    page.evaluate(([s, o]) => window.__combatLab!.spawnAt(s, o), [species, offset] as const);

/** The player standing in open ground, nothing within 500px, kept alive for the fight. */
export const standInOpen = (page: Page): Promise<Point> =>
    page.evaluate(() => {
        window.__combatLab!.keepPlayerAlive();
        return window.__combatLab!.placeInOpen(500);
    });

/** In contact: close enough to hit the player, with a little slack. */
export const inContact = (enemy: EnemyView, at: Point): boolean =>
    distance(enemy, at) <= enemy.reach + 16;

/** Angle (degrees, 0-360) of `p` as seen from `from`. */
export const bearing = (from: Point, p: Point): number =>
    ((Math.atan2(p.y - from.y, p.x - from.x) * 180) / Math.PI + 360) % 360;

/** Smallest angle (degrees) between two bearings. */
export const angleBetween = (a: number, b: number): number => {
    const d = Math.abs(a - b) % 360;
    return d > 180 ? 360 - d : d;
};

/** Samples `read` every `everyMs` for `forMs`, returning each sample. */
export async function sample<T>(
    page: Page,
    forMs: number,
    everyMs: number,
    read: () => Promise<T>
): Promise<T[]> {
    const out: T[] = [];
    for (let t = 0; t < forMs; t += everyMs) {
        out.push(await read());
        await page.waitForTimeout(everyMs);
    }
    return out;
}
