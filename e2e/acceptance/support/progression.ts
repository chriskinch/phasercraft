import { expect, type Page } from "@playwright/test";

// Domain helpers for acceptance specs about progression (goals epic #1150).
//
// Specs talk about the player, trips, biomes and the town, never about scenes
// or sprites. The game side is the Progression group's own in-page API,
// `window.__progressionLab`, which exists only while God mode is on: the
// Progression Settings tools call the same API. This file holds the shared
// base (#1152 builds it); each issue adds its own methods in its own support
// file by extending `ProgressionLabApi`. Build PRs implement it; these helpers
// and the specs that use them do not change.

/** Preset ids offered by `presetIds()`. */
export type PresetId =
    | "new-player"
    | "forest-boss"
    | "desert-start"
    | "desert-boss"
    | "tundra-start"
    | "tundra-boss";

/**
 * The shared base of `window.__progressionLab` (#1152). The game declares the
 * window property itself, so specs reach it through `lab(page)` helpers in
 * each issue's support file rather than a second global declaration here.
 */
export interface ProgressionLabApi {
    /** Copies the real character into the playtest sandbox slot. */
    startPlaytest(): void;
    /** Puts the real character back exactly as it was. */
    endPlaytest(): void;
    isPlaytesting(): boolean;
    /** Sets the sandbox character to a progression preset; throws on an unknown id. */
    applyPreset(id: PresetId): void;
    presetIds(): string[];
}

const SETTINGS_KEY = "settings";

/** Opens the game at the main menu, God mode on, normal start (town). */
export async function openGame(page: Page, godMode = true): Promise<void> {
    await page.addInitScript(
        ([key, god]) => {
            window.localStorage.setItem(
                key,
                JSON.stringify({ godMode: god, startLocation: "default" })
            );
        },
        [SETTINGS_KEY, godMode] as const
    );
    await page.goto("/");
    await expect(page.getByRole("button", { name: "Start" })).toBeVisible();
}

/** From the main menu: a new Warrior in town (callers wait for their scene). */
export async function startInTown(page: Page): Promise<void> {
    if (await page.locator("#settings").isVisible()) {
        await page.getByRole("button", { name: "X", exact: true }).first().click();
    }
    await page.getByRole("button", { name: "Start" }).click();
    await page.getByRole("button", { name: "Select" }).first().click();
    await page.getByRole("button", { name: "Warrior", exact: true }).click();
    await page.waitForFunction(() => "__progressionLab" in window);
}

/** From the main menu: the Settings screen's Progression group. */
export async function openProgression(page: Page) {
    await page.getByRole("button", { name: "Settings" }).click();
    return page.getByRole("group", { name: "Progression" });
}

export { expect };
