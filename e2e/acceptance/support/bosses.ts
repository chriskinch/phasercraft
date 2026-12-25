import { type Locator, type Page } from "@playwright/test";
import {
    type BiomeLabApi,
    type BiomeName,
    closeSettings,
    expect,
    openBiomePicker,
    openProgression,
    pickerEntry,
    startPlaytest,
} from "./biomes";

// Domain helpers for acceptance specs about biome bosses (goals epic #1150,
// boss system #1156).
//
// Specs talk about bosses, arenas, kills and drops, never about scenes or
// store slices. Fights happen on the canvas, so the game's God-mode seam
// `window.__progressionLab` reports the boss and the arena and lands the
// killing blow through the normal kill path. Build PRs implement `BossLabApi`;
// these helpers and the specs that use them do not change.

/** The boss of the biome the player is in, as the player would see it. */
export interface BossState {
    /** Its species name, e.g. "Thornmane". */
    name: string;
    /** The level shown on its health bar. */
    level: number;
    /** Health left, 0-1. */
    health: number;
    /** Fight phase: 1, 2 or 3. */
    phase: number;
}

/** The boss part of `window.__progressionLab` (God mode only). */
export interface BossLabApi {
    /** The current biome's boss while it is alive, or null (dead, or not in a biome). */
    boss(): BossState | null;
    /** True while the player stands inside the current biome's boss arena. */
    inArena(): boolean;
    /** True while the arena's entrance is closed. */
    arenaSealed(): boolean;
    /**
     * How deep the arena sits: its distance from the biome's entry point as a
     * fraction (0-1) of the farthest walkable distance in that biome.
     */
    arenaDepth(): number;
    /** True when the minimap shows the current biome's arena. */
    minimapShowsArena(): boolean;
    /** Sets the boss's health (0-1), as the Combat lab's phase tools do. */
    setBossHealth(fraction: number): void;
    /** Kills the boss as if the player landed the killing blow. */
    killBoss(): void;
    /** Names of everything the last boss kill dropped, one per drop (e.g. "scroll"). */
    lastBossDrops(): string[];
    /** Every banner shown since the biome was entered, oldest first. */
    banners(): string[];
    /** Walks the player towards the arena's entrance for `seconds`. */
    walkToArenaExit(seconds: number): Promise<void>;
    /** Sends the player back to town, as Esc in a biome does. */
    returnToTown(): void;
    /** Opens the character menu (Equipment, Bestiary...), as the HUD's bag button does. */
    openCharacterMenu(): void;
}

type LabWindow = Window & { __progressionLab?: BiomeLabApi & BossLabApi };

/** Each biome's boss, as Chris picked them (concept board, 2026-12-24). */
export const BOSSES: Record<BiomeName, { name: string; level: number }> = {
    Forest: { name: "Thornmane", level: 20 },
    Desert: { name: "Dune Wyrm", level: 35 },
    Tundra: { name: "Winter King", level: 50 },
};

export const bossLab = (page: Page) => ({
    boss: () => page.evaluate(() => (window as LabWindow).__progressionLab!.boss()),
    inArena: () => page.evaluate(() => (window as LabWindow).__progressionLab!.inArena()),
    arenaSealed: () => page.evaluate(() => (window as LabWindow).__progressionLab!.arenaSealed()),
    arenaDepth: () => page.evaluate(() => (window as LabWindow).__progressionLab!.arenaDepth()),
    minimapShowsArena: () =>
        page.evaluate(() => (window as LabWindow).__progressionLab!.minimapShowsArena()),
    setBossHealth: (fraction: number) =>
        page.evaluate((f) => (window as LabWindow).__progressionLab!.setBossHealth(f), fraction),
    killBoss: () => page.evaluate(() => (window as LabWindow).__progressionLab!.killBoss()),
    lastBossDrops: () =>
        page.evaluate(() => (window as LabWindow).__progressionLab!.lastBossDrops()),
    banners: () => page.evaluate(() => (window as LabWindow).__progressionLab!.banners()),
    walkToArenaExit: (seconds: number) =>
        page.evaluate((s) => (window as LabWindow).__progressionLab!.walkToArenaExit(s), seconds),
    returnToTown: () => page.evaluate(() => (window as LabWindow).__progressionLab!.returnToTown()),
    openCharacterMenu: () =>
        page.evaluate(() => (window as LabWindow).__progressionLab!.openCharacterMenu()),
});

/** The Progression group's "Go to <Biome> boss" button. */
export const goToBossButton = (group: Locator, biome: BiomeName): Locator =>
    group.getByRole("button", { name: `Go to ${biome} boss`, exact: true });

/**
 * From town: starts a playtest and uses Progression's "Go to <Biome> boss",
 * leaving the player standing in that biome's boss arena.
 */
export async function goToBoss(page: Page, biome: BiomeName): Promise<void> {
    const group = await openProgression(page);
    await startPlaytest(group);
    await goToBossButton(group, biome).click();
    if (await page.getByTestId("menu-container").isVisible()) await closeSettings(page);
    await expect
        .poll(() => page.evaluate(() => (window as LabWindow).__progressionLab!.currentBiome()))
        .toBe(biome.toLowerCase());
    await expect.poll(() => bossLab(page).inArena()).toBe(true);
}

/** Waits until the boss of the current biome is alive and reporting. */
export async function waitForBoss(page: Page): Promise<BossState> {
    await expect.poll(() => bossLab(page).boss()).not.toBeNull();
    return (await bossLab(page).boss())!;
}

/** From a biome: back to town, standing there. */
export async function backToTown(page: Page): Promise<void> {
    await bossLab(page).returnToTown();
    await page.waitForFunction(() => (window as LabWindow).__progressionLab?.inTown() === true);
}

/** From a biome: back to town, then through the gate into `biome` again. */
export async function newTrip(page: Page, biome: BiomeName): Promise<void> {
    await backToTown(page);
    const picker = await openBiomePicker(page);
    await pickerEntry(picker, biome).getByRole("button", { name: "Travel" }).click();
    await expect
        .poll(() => page.evaluate(() => (window as LabWindow).__progressionLab!.currentBiome()))
        .toBe(biome.toLowerCase());
}

export { expect };
