import { expect, type Page } from "@playwright/test";

// Domain helpers for acceptance specs about the difficulty retune (#1153,
// goals epic #1150): area levels, creature strength, level gains and XP.
//
// The game side is the Progression lab's in-page API, `window.__progressionLab`
// (src/store/progressionLab.ts), which exists only while God mode is on. The
// retune's methods sit under its `retune` key; build PRs add them there. The
// base type lives in support/progression.ts, so this file reads them through
// its own interface instead of redeclaring `window.__progressionLab`.

export type Biome = "forest" | "desert" | "tundra";

/** A creature's numbers as it would spawn: level shown, health, damage per hit. */
export interface Creature {
    level: number;
    health: number;
    damage: number;
}

/** The player stats a level-up raises. */
export interface LevelledStats {
    attack_power: number;
    magic_power: number;
    defence: number;
    health_max: number;
}

/** The retune's methods, at `window.__progressionLab.retune`. */
export interface RetuneLabApi {
    /** True once a biome is running with the player in it. */
    ready(): boolean;
    /**
     * The area level shown at `fraction` of the way from a biome's entrance
     * (0) to its far edge (1).
     */
    areaLevel(biome: Biome, fraction: number): number;
    /** A regular (not miniboss) `species` as it would spawn at `areaLevel` in `biome`. */
    creatureAt(species: string, biome: Biome, areaLevel: number): Creature;
    /** A species' base numbers, before any level scaling. */
    speciesBase(species: string): { health: number; damage: number };
    /** Sets the character's level, as the God mode level control does. */
    setLevel(level: number): void;
    /** The character's current stats (class, gear and level gains). */
    playerStats(): LevelledStats;
    /**
     * Spawns a regular `species` next to the player at `areaLevel`, has the
     * player defeat it, and returns the XP the kill paid.
     */
    defeat(species: string, areaLevel: number): Promise<number>;
}

const SETTINGS_KEY = "settings";

// The retune's view of `window.__progressionLab`, inside the page.
type LabWindow = Window & { __progressionLab?: { retune?: RetuneLabApi } };

/**
 * Opens the game with God mode on and starts a new `playerClass` character
 * straight in the Forest (the Combat start location).
 */
export async function enterForest(page: Page, playerClass = "Warrior"): Promise<void> {
    await page.addInitScript((key) => {
        window.localStorage.setItem(
            key,
            JSON.stringify({ godMode: true, startLocation: "combat" })
        );
    }, SETTINGS_KEY);
    await page.goto("/");
    await page.getByRole("button", { name: "Start" }).click();
    await page.getByRole("button", { name: "Select" }).first().click();
    await page.getByRole("button", { name: playerClass, exact: true }).click();
    await page.waitForFunction(
        () => (window as LabWindow).__progressionLab?.retune?.ready() === true
    );
}

export const areaLevel = (page: Page, biome: Biome, fraction: number) =>
    page.evaluate(([b, f]) => (window as LabWindow).__progressionLab!.retune!.areaLevel(b, f), [
        biome,
        fraction,
    ] as const);

export const creatureAt = (page: Page, species: string, biome: Biome, level: number) =>
    page.evaluate(
        ([s, b, l]) => (window as LabWindow).__progressionLab!.retune!.creatureAt(s, b, l),
        [species, biome, level] as const
    );

export const speciesBase = (page: Page, species: string) =>
    page.evaluate((s) => (window as LabWindow).__progressionLab!.retune!.speciesBase(s), species);

export const setLevel = (page: Page, level: number) =>
    page.evaluate((l) => (window as LabWindow).__progressionLab!.retune!.setLevel(l), level);

export const playerStats = (page: Page) =>
    page.evaluate(() => (window as LabWindow).__progressionLab!.retune!.playerStats());

export const defeat = (page: Page, species: string, level: number) =>
    page.evaluate(([s, l]) => (window as LabWindow).__progressionLab!.retune!.defeat(s, l), [
        species,
        level,
    ] as const);

export { expect };
