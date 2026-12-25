import { expect, type Locator, type Page } from "@playwright/test";

// Domain helpers for acceptance specs about the player's progress through the
// biomes (goals epic #1150).
//
// Specs talk about the town gate, the biome picker, saves and the Progression
// tools, never about scenes or store slices. Two parts of the town are reached
// only through the canvas (the gate is walked into, the System menu is a HUD
// button), so the game's God-mode seam `window.__progressionLab` does just
// those things, the way a player would. Build PRs implement `BiomeLabApi`;
// these helpers and the specs that use them do not change.

/**
 * The biome-unlock part of the goals epic's in-page seam,
 * `window.__progressionLab`, which exists only while God mode is on. Other
 * goals features add their own methods to the same object.
 */
export interface BiomeLabApi {
    /** True once the player is standing in town. */
    inTown(): boolean;
    /** The biome the player is in (e.g. "forest"), or null when not in one. */
    currentBiome(): string | null;
    /** Walks the player into the town gate, which opens the biome picker. */
    enterGate(): void;
    /** Opens Settings in-game, as the System menu's Settings button does. */
    openSettings(): void;
    /** Saves to the current slot, as the System menu's Save button does. */
    saveGame(): void;
}

// Typed by intersection rather than a global `Window` declaration, so the
// game's own declaration of `__progressionLab` can sit beside it.
type LabWindow = Window & { __progressionLab?: BiomeLabApi };

export const BIOMES = ["Forest", "Desert", "Tundra"] as const;
export type BiomeName = (typeof BIOMES)[number];

const SETTINGS_KEY = "settings";

/** A save as written before biome locks existed: no unlock or boss fields. */
export function saveFromBeforeLocks(slot: string) {
    return {
        game: {
            character: "Warrior",
            saveSlot: slot,
            level: { currentLevel: 12, xpRemaining: 0, toNextLevel: 100 },
            coins: 300,
        },
    };
}

/** A save whose player has opened `unlocked` and killed the bosses in `bossKills`. */
export function saveWithProgress(
    slot: string,
    unlocked: string[],
    bossKills: Record<string, number>
) {
    const save = saveFromBeforeLocks(slot);
    return { game: { ...save.game, unlockedBiomes: unlocked, bossKills } };
}

/** Opens the game at the main menu with God mode on and the normal start (town). */
export async function openGame(page: Page, saves: Record<string, unknown> = {}): Promise<void> {
    await page.addInitScript(
        ([key, seeded]) => {
            window.localStorage.setItem(
                key,
                JSON.stringify({ godMode: true, startLocation: "default" })
            );
            for (const [slot, save] of Object.entries(seeded)) {
                window.localStorage.setItem(slot, JSON.stringify(save));
            }
        },
        [SETTINGS_KEY, saves] as const
    );
    await page.goto("/");
    await expect(page.getByRole("button", { name: "Start" })).toBeVisible();
}

async function dismissInstallBanner(page: Page): Promise<void> {
    const dismiss = page.getByRole("button", { name: "Dismiss install banner" });
    if (await dismiss.isVisible()) await dismiss.click();
}

async function waitInTown(page: Page): Promise<void> {
    await page.waitForFunction(() => (window as LabWindow).__progressionLab?.inTown() === true);
}

export const lab = (page: Page) => ({
    inTown: () => page.evaluate(() => (window as LabWindow).__progressionLab!.inTown()),
    saveGame: () => page.evaluate(() => (window as LabWindow).__progressionLab!.saveGame()),
});

/** From the main menu: a brand-new Warrior, standing in town. */
export async function startNewCharacter(page: Page): Promise<void> {
    await dismissInstallBanner(page);
    await page.getByRole("button", { name: "Start" }).click();
    await page.getByRole("button", { name: "Select" }).first().click();
    await page.getByRole("button", { name: "Warrior", exact: true }).click();
    await waitInTown(page);
}

/** From the main menu: loads the first saved slot, standing in town. */
export async function loadFirstSave(page: Page): Promise<void> {
    await dismissInstallBanner(page);
    await page.getByRole("button", { name: "Start" }).click();
    await page.getByRole("button", { name: "Load", exact: true }).first().click();
    await waitInTown(page);
}

/** Walks into the town gate and returns the biome picker. */
export async function openBiomePicker(page: Page): Promise<Locator> {
    await page.evaluate(() => (window as LabWindow).__progressionLab!.enterGate());
    await expect(page.getByText("Choose a Biome", { exact: true })).toBeVisible();
    return page.getByTestId("menu-container");
}

/** One biome's entry in the picker. */
export const pickerEntry = (picker: Locator, biome: BiomeName): Locator =>
    picker
        .getByRole("listitem")
        .filter({ has: picker.page().getByRole("heading", { name: biome, exact: true }) });

/** Asserts a biome can be travelled to: it offers Travel and says nothing of a lock. */
export async function expectOpen(picker: Locator, biome: BiomeName): Promise<void> {
    const entry = pickerEntry(picker, biome);
    await expect(entry.getByRole("button", { name: "Travel" })).toBeEnabled();
    await expect(entry.getByText(/locked/i)).toHaveCount(0);
}

/**
 * Asserts a biome is locked: no usable Travel, a "Locked" mark, and
 * "Defeat the <boss> in the <previous biome>".
 */
export async function expectLocked(
    picker: Locator,
    biome: BiomeName,
    bossIn: BiomeName
): Promise<void> {
    const entry = pickerEntry(picker, biome);
    await expect(entry.getByText(/locked/i)).toBeVisible();
    await expect(entry.getByText(new RegExp(`Defeat the .+ in the ${bossIn}`))).toBeVisible();
    const travel = entry.getByRole("button", { name: "Travel" });
    if ((await travel.count()) > 0) await expect(travel).toBeDisabled();
}

/** Closes the picker with its X, leaving the player in town. */
export async function closePicker(page: Page): Promise<void> {
    await page.getByRole("button", { name: "X", exact: true }).first().click();
    await expect(page.getByText("Choose a Biome", { exact: true })).toBeHidden();
}

/** In town: opens Settings and returns its Progression group. */
export async function openProgression(page: Page): Promise<Locator> {
    await page.evaluate(() => (window as LabWindow).__progressionLab!.openSettings());
    const group = page.getByRole("group", { name: "Progression" });
    await expect(group).toBeVisible();
    return group;
}

/** Closes Settings (and the System menu behind it) with their X, back to the game. */
export async function closeSettings(page: Page): Promise<void> {
    const menu = page.getByTestId("menu-container");
    for (let i = 0; i < 3 && (await menu.isVisible()); i++) {
        await page.getByRole("button", { name: "X", exact: true }).first().click();
    }
    await expect(menu).toBeHidden();
}

/** In the Progression group: Start playtest (a no-op if one is running). */
export async function startPlaytest(group: Locator): Promise<void> {
    const start = group.getByRole("button", { name: "Start playtest" });
    if ((await start.count()) > 0) await start.click();
    await expect(group.getByRole("button", { name: "End playtest" })).toBeVisible();
}

/** A Progression fine control, e.g. "Desert unlocked" or "Forest boss killed". */
export const fineControl = (group: Locator, name: string): Locator =>
    group.getByRole("checkbox", { name, exact: true });

export const currentBiome = (page: Page): Promise<string | null> =>
    page.evaluate(() => (window as LabWindow).__progressionLab!.currentBiome());

export { expect };
