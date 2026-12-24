import { expect, type Page } from "@playwright/test";

// Domain helpers for acceptance specs about the area level readout on the HUD
// (#1154, goals epic #1150): "Area Lv N", coloured against the player's level.
//
// The game side is the Progression lab's in-page API, `window.__progressionLab`
// (src/store/progressionLab.ts), which exists only while God mode is on. This
// feature's methods sit under its `areaHud` key; the build PR adds them. The
// base type lives in the base seam, so this file reads them through its own
// interface instead of redeclaring `window.__progressionLab`.
//
// The readout itself is read from the page: an element whose text is
// "Area Lv N", carrying `data-danger` set to one of the `Danger` values below.

export type Biome = "forest" | "desert" | "tundra";

/** How the readout is coloured against the player's level. */
export type Danger = "grey" | "green" | "yellow" | "red";

/** What `window.__progressionLab.areaHud` offers while God mode is on. */
export interface AreaHudApi {
    /** True once a biome or the town is running with the player in it. */
    ready(): boolean;
    /** Sends the player to `biome`, standing at its entrance, as travel does. */
    travel(biome: Biome): void;
    /**
     * Moves the player, as if they had walked there, to the walkable point
     * nearest to `fraction` of the way from the current biome's entrance (0)
     * to its far edge (1).
     */
    goToFraction(fraction: number): void;
    /**
     * Moves the player, as if they had walked there, to the nearest walkable
     * point in the current biome whose area level is `level`.
     */
    goToAreaLevel(level: number): void;
    /** How far out the player stands now, 0 at the entrance to 1 at the far edge. */
    fraction(): number;
    /** Sets the character's level, as the God mode level control does. */
    setLevel(level: number): void;
}

type LabWindow = Window & { __progressionLab?: { areaHud?: AreaHudApi } };

const SETTINGS_KEY = "settings";

/**
 * Opens the game with God mode on and starts a new Warrior, straight in the
 * Forest ("combat") or in town ("default").
 */
async function start(page: Page, startLocation: "combat" | "default"): Promise<void> {
    await page.addInitScript(
        ([key, location]) => {
            window.localStorage.setItem(
                key,
                JSON.stringify({ godMode: true, startLocation: location })
            );
        },
        [SETTINGS_KEY, startLocation] as const
    );
    await page.goto("/");
    await page.getByRole("button", { name: "Start" }).click();
    await page.getByRole("button", { name: "Select" }).first().click();
    await page.getByRole("button", { name: "Warrior", exact: true }).click();
    await page.waitForFunction(
        () => (window as LabWindow).__progressionLab?.areaHud?.ready() === true
    );
}

export const enterForest = (page: Page) => start(page, "combat");
export const enterTown = (page: Page) => start(page, "default");

/** Sends the player to the entrance of `biome` and waits for it to be running. */
export async function travel(page: Page, biome: Biome): Promise<void> {
    await page.evaluate((b) => (window as LabWindow).__progressionLab!.areaHud!.travel(b), biome);
    await page.waitForFunction(
        () => (window as LabWindow).__progressionLab?.areaHud?.ready() === true
    );
}

export const goToFraction = (page: Page, fraction: number) =>
    page.evaluate(
        (f) => (window as LabWindow).__progressionLab!.areaHud!.goToFraction(f),
        fraction
    );

export const goToAreaLevel = (page: Page, level: number) =>
    page.evaluate((l) => (window as LabWindow).__progressionLab!.areaHud!.goToAreaLevel(l), level);

export const fraction = (page: Page) =>
    page.evaluate(() => (window as LabWindow).__progressionLab!.areaHud!.fraction());

export const setLevel = (page: Page, level: number) =>
    page.evaluate((l) => (window as LabWindow).__progressionLab!.areaHud!.setLevel(l), level);

/** The area level readout on the HUD. */
export const readout = (page: Page) => page.getByText(/^Area Lv \d+$/);

/** Waits for the readout to show `level`. */
export async function expectAreaLevel(page: Page, level: number): Promise<void> {
    await expect(readout(page)).toHaveText(`Area Lv ${level}`);
}

/** The level the readout shows now. */
export async function shownLevel(page: Page): Promise<number> {
    const text = (await readout(page).textContent()) ?? "";
    return Number(text.replace("Area Lv ", ""));
}

/** Waits for the readout to be coloured `danger`. */
export async function expectDanger(page: Page, danger: Danger): Promise<void> {
    await expect(readout(page)).toHaveAttribute("data-danger", danger);
}

export { expect };
