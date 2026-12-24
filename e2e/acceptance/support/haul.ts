import type { Page } from "@playwright/test";
import type { ProgressionLabApi } from "./progression";

// Haul helpers for the death haul (#1164). Extends the shared
// `window.__progressionLab` with the trip and satchel methods below.

export type BiomeId = "forest" | "desert" | "tundra";
export type Area = BiomeId | "town" | "trial";

export interface Point {
    x: number;
    y: number;
}

/** What the player owns right now, counted the way the satchel counts it. */
export interface Belongings {
    coins: number;
    /** Ids of unequipped gear in the bag. */
    bagGear: string[];
    /** Ids of equipped gear. */
    equippedGear: string[];
    /** Every other item counted one per unit: parts, specials, scrolls, schematics. */
    otherItems: number;
    level: number;
    xp: number;
}

export interface Satchel extends Point {
    biome: BiomeId;
    coins: number;
    /** Gear pieces plus every other unit, as the picker counts them. */
    items: number;
}

export interface HaulLabApi extends ProgressionLabApi {
    /** True once a scene is running with the player in it (false on the game-over screen). */
    ready(): boolean;
    area(): Area;
    belongings(): Belongings;
    /** Travels through the gate to a biome, or back to town (banking the haul). */
    travel(to: BiomeId | "town"): void;
    /** Starts the ascension trial (God mode skips the level check). */
    enterTrial(): void;
    /** Picks up loot where the player stands, as if it dropped from a kill. */
    pickUp(loot: { coins?: number; gear?: number; parts?: number }): string[];
    /** Equips a bagged gear piece by id. */
    equip(id: string): void;
    /** Grants XP as a kill would. */
    gainXp(xp: number): void;
    /** Kills the player where they stand. */
    killPlayer(): void;
    /** The game-over screen's haul line, or null when it shows none. */
    gameOverHaulLine(): string | null;
    /** Opens the biome picker, as walking into the town gate does. */
    openBiomePicker(): void;
    /** Presses RESTART on the game-over screen. */
    restart(): void;
    /** Moves the player to a point (or the nearest walkable one). */
    moveTo(point: Point): Point;
    player(): Point;
    /** The waiting satchel, or null. */
    satchel(): Satchel | null;
    /** True while the minimap shows a satchel marker. */
    minimapShowsSatchel(): boolean;
    /** Progression tool: drops a test satchel at the player. */
    dropTestHaul(haul: { coins: number; items: number }): void;
    /** Progression tool: removes the waiting satchel. */
    clearHaul(): void;
}

const lab = "__progressionLab";

/** Calls a haul method on the in-page lab. */
export function haul<K extends keyof HaulLabApi>(
    page: Page,
    method: K,
    ...args: HaulLabApi[K] extends (...a: infer A) => unknown ? A : never
): Promise<HaulLabApi[K] extends (...a: never[]) => infer R ? Awaited<R> : never> {
    return page.evaluate(
        ([l, m, a]) => {
            const api = (window as unknown as Record<string, Record<string, Function>>)[l]!;
            return api[m]!(...(a as unknown[]));
        },
        [lab, method as string, args] as const
    ) as never;
}

/** Waits until the player is in `area` with the scene running. */
export async function arriveIn(page: Page, area: Area): Promise<void> {
    await page.waitForFunction(
        ([l, a]) => {
            const api = (window as unknown as Record<string, Record<string, Function>>)[l];
            return api?.ready?.() === true && api?.area?.() === a;
        },
        [lab, area] as const
    );
}

/** Kills the player and waits until the game puts them back in town. */
export async function dieAndRestart(page: Page): Promise<void> {
    await haul(page, "killPlayer");
    await page.waitForFunction(
        (l) =>
            (window as unknown as Record<string, Record<string, Function>>)[l]?.ready?.() === false,
        lab
    );
    await haul(page, "restart");
    await arriveIn(page, "town");
}

/** Goes to a biome and waits for it. */
export async function goTo(page: Page, to: BiomeId | "town"): Promise<void> {
    await haul(page, "travel", to);
    await arriveIn(page, to);
}
