import { expect, type Locator, type Page } from "@playwright/test";

// Domain helpers for acceptance specs about first-time hints (#1163, goals
// epic #1150).
//
// Specs talk about drops, the player's bag and town buildings, never about
// scenes, sprites or store slices. The game side is the goals epic's shared
// seam, `window.__progressionLab` (God mode only, src/store/progressionLab.ts),
// whose `drops` member is this file's `DropsApi`: it drops a chosen kind of
// loot at the player's feet. Build PRs implement it; these helpers and the
// specs that use them do not change.

/** The kinds of first pickup that get a hint. */
export type DropKind =
    | "sealed-scroll"
    | "schematic"
    | "special"
    | "monster-part"
    | "epic-passive-scroll"
    | "passive-scroll"
    | "spell-scroll";

/** What `window.__progressionLab.drops` offers while God mode is on. */
export interface DropsApi {
    /** True once a biome is running with the player in it. */
    ready(): boolean;
    /**
     * Drops one `kind` of loot at the player's feet, as an enemy would, and
     * resolves once the player has picked it up. Which item of that kind is
     * the game's choice. A "passive-scroll" is never epic.
     */
    collect(kind: DropKind): Promise<void>;
}

/**
 * The part of `window.__progressionLab` these specs use. Read through a cast
 * (`window as unknown as WithDrops`) so this file does not clash with the base
 * seam's own type.
 */
export interface WithDrops {
    __progressionLab?: { drops?: DropsApi };
}

const SETTINGS_KEY = "settings";

/** Settings for a test run: God mode on or off, starting in a fight. */
async function applySettings(page: Page, godMode: boolean): Promise<void> {
    await page.addInitScript(
        ([key, god]) => {
            window.localStorage.setItem(
                key,
                JSON.stringify({ godMode: god, startLocation: god ? "combat" : "default" })
            );
        },
        [SETTINGS_KEY, godMode] as const
    );
}

async function dismissInstallBanner(page: Page): Promise<void> {
    const dismiss = page.getByRole("button", { name: "Dismiss install banner" });
    if (await dismiss.isVisible()) await dismiss.click();
}

async function waitForField(page: Page): Promise<void> {
    await page.waitForFunction(
        () => (window as unknown as WithDrops).__progressionLab?.drops?.ready() === true
    );
}

/** A brand-new Warrior, out in the forest, with God mode on. */
export async function newCharacterInTheField(page: Page): Promise<void> {
    await applySettings(page, true);
    await page.goto("/");
    await dismissInstallBanner(page);
    await page.getByRole("button", { name: "Start", exact: true }).click();
    await page.getByRole("button", { name: "Select" }).first().click();
    await page.getByRole("button", { name: "Warrior", exact: true }).click();
    await waitForField(page);
}

/**
 * A save made before hints existed, holding `holds` (sealed scrolls of the
 * fire school and a schematic), loaded and out in the forest, God mode on.
 */
export async function oldSaveInTheField(
    page: Page,
    holds: { sealedScrolls?: number; schematics?: number }
): Promise<void> {
    const slot = "slot_a";
    const game = {
        character: "Warrior",
        saveSlot: slot,
        level: { currentLevel: 8, xpRemaining: 0, toNextLevel: 100 },
        coins: 250,
        ...(holds.sealedScrolls ? { sealedScrolls: { fire: holds.sealedScrolls } } : {}),
        ...(holds.schematics ? { schematics: { "frostfang-blade": holds.schematics } } : {}),
    };
    await page.addInitScript(([key, value]) => window.localStorage.setItem(key, value), [
        slot,
        JSON.stringify({ game }),
    ] as const);
    await applySettings(page, true);
    await page.goto("/");
    await dismissInstallBanner(page);
    await page.getByRole("button", { name: "Start", exact: true }).click();
    await page.getByRole("button", { name: "Load", exact: true }).first().click();
    await waitForField(page);
}

/** True if the test-only drop tool is in the game. */
export const hasDropTool = (page: Page): Promise<boolean> =>
    page.evaluate(() => (window as unknown as WithDrops).__progressionLab?.drops !== undefined);

/** Opens the game with God mode off and plays a new Warrior into town. */
export async function newCharacterWithoutGodMode(page: Page): Promise<void> {
    await applySettings(page, false);
    await page.goto("/");
    await dismissInstallBanner(page);
    await page.getByRole("button", { name: "Start", exact: true }).click();
    await page.getByRole("button", { name: "Select" }).first().click();
    await page.getByRole("button", { name: "Warrior", exact: true }).click();
    await expect(page.locator('[data-testid="menu-container"]')).toHaveCount(0);
}

/** The player picks up one `kind` of loot in the field. */
export async function pickUp(page: Page, kind: DropKind): Promise<void> {
    await page.evaluate(
        (k) => (window as unknown as WithDrops).__progressionLab!.drops!.collect(k),
        kind
    );
}

/** A one-line hint on screen whose text mentions `place`. */
export const hintNaming = (page: Page, place: RegExp): Locator =>
    page.getByRole("status").filter({ hasText: place });

/** Any hint on screen that points to a town building or the bag. */
export const anyHint = (page: Page): Locator =>
    page.getByRole("status").filter({ hasText: /Arcanum|Blacksmith|bag/i });

/** No hint shows within `seconds` of now. */
export async function expectNoHint(page: Page, seconds = 3): Promise<void> {
    const deadline = Date.now() + seconds * 1000;
    while (Date.now() < deadline) {
        await expect(anyHint(page)).toHaveCount(0);
        await page.waitForTimeout(250);
    }
}

/** Waits until no hint is on screen (the last one has timed out). */
export async function waitForHintsToClear(page: Page): Promise<void> {
    await expect(anyHint(page)).toHaveCount(0, { timeout: 15_000 });
}

export { expect };
