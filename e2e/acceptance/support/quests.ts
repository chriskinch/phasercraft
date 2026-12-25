import { expect, type Locator, type Page } from "@playwright/test";

// Domain helpers for acceptance specs about the town quest board (#1165, goals
// epic #1150).
//
// Specs talk about milestones, rewards and visits to the board, never about
// scenes or reducers. The game side is the Progression group's in-page API,
// `window.__progressionLab` (#1152), which exists only while God mode is on.
// Its shared base (playtest, presets) lives in support/progression.ts; the
// quest controls below are this issue's additions to the same object, read
// through `quests()` so the two spec files never edit each other.

/** A milestone's state on the board's ladder (1–14). */
export type MilestoneState = "open" | "done" | "paid";

export interface Carrying {
    coins: number;
    /** Unequipped gear in the bags. */
    inventory: { slot: string; rarity: string }[];
    /** Sealed scrolls held, all schools. */
    sealedScrolls: number;
}

/** The quest controls #1165 adds to `window.__progressionLab`. */
export interface QuestLabApi {
    /** True once town or a biome is running with the player in it. */
    ready(): boolean;
    /** Every milestone's state, by ladder number 1–14. */
    quests(): Record<number, MilestoneState>;
    /** Sets one milestone, as the Progression group's milestone rows do. */
    setQuest(milestone: number, state: MilestoneState): void;
    /** What the player is carrying. */
    carrying(): Carrying;
    /** Puts the player on a town building's spot, e.g. "quest board", "merchant". */
    standAt(building: string): void;
    /** A town building's spot (where standing shows its action button), world px. */
    buildingAt(building: string): { x: number; y: number };
    /** Where a HUD canvas button sits, in page (CSS) px, for tapping it. */
    hudButton(name: "system"): { x: number; y: number };
}

/** The quest controls, inside the page. */
export const QUEST_LAB = "__progressionLab";

const SETTINGS_KEY = "settings";

/** The 14 milestones, in ladder order, as the board names them. */
export const MILESTONES = [
    "Kill 10 enemies in the Forest",
    "Equip an item from a drop",
    "Sell something to the Merchant",
    "Reach the Standing Stones",
    "Unseal a scroll at the Arcanum",
    "Find 3 Forest points of interest",
    "Craft at the Blacksmith from a schematic",
    "Kill a miniboss",
    "Attune a passive",
    "Defeat the Forest boss",
    "Collect 10 Forest monster parts after opening Desert",
    "Defeat the Desert boss",
    "Merge a spell to level 3",
    "Defeat the Tundra boss",
] as const;

function lab(page: Page) {
    return {
        quests: () =>
            page.evaluate(
                (k) => (window as unknown as Record<string, QuestLabApi>)[k]!.quests(),
                QUEST_LAB
            ),
        setQuest: (milestone: number, state: MilestoneState) =>
            page.evaluate(
                ([k, m, s]) =>
                    (window as unknown as Record<string, QuestLabApi>)[k]!.setQuest(
                        m as number,
                        s as MilestoneState
                    ),
                [QUEST_LAB, milestone, state] as const
            ),
        carrying: () =>
            page.evaluate(
                (k) => (window as unknown as Record<string, QuestLabApi>)[k]!.carrying(),
                QUEST_LAB
            ),
        hudButton: (name: "system") =>
            page.evaluate(
                ([k, n]) =>
                    (window as unknown as Record<string, QuestLabApi>)[k]!.hudButton(n as "system"),
                [QUEST_LAB, name] as const
            ),
        standAt: (building: string) =>
            page.evaluate(
                ([k, b]) => (window as unknown as Record<string, QuestLabApi>)[k]!.standAt(b),
                [QUEST_LAB, building] as const
            ),
    };
}

export const quests = (page: Page) => lab(page).quests();
export const setQuest = (page: Page, milestone: number, state: MilestoneState) =>
    lab(page).setQuest(milestone, state);
export const carrying = (page: Page) => lab(page).carrying();

/** Where the quest board and the town gate stand, world px. */
export const boardAndGate = (page: Page) =>
    page.evaluate((k) => {
        const lab = (window as unknown as Record<string, QuestLabApi>)[k]!;
        return { board: lab.buildingAt("quest board"), gate: lab.buildingAt("gate") };
    }, QUEST_LAB);

/** Sets several milestones at once. */
export async function setQuests(
    page: Page,
    milestones: number[],
    state: MilestoneState
): Promise<void> {
    for (const m of milestones) await setQuest(page, m, state);
}

async function writeSettings(page: Page, godMode: boolean): Promise<void> {
    // The town action button floats; with motion reduced it holds still to be clicked.
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.addInitScript(
        ([key, god]) => {
            window.localStorage.setItem(key, JSON.stringify({ godMode: god }));
        },
        [SETTINGS_KEY, godMode] as const
    );
}

async function waitForLab(page: Page): Promise<void> {
    await page.waitForFunction(
        (k) => (window as unknown as Record<string, QuestLabApi | undefined>)[k]?.ready() === true,
        QUEST_LAB
    );
}

/** God mode on: a new Warrior standing in town. */
export async function newCharacterInTown(page: Page): Promise<void> {
    await writeSettings(page, true);
    await page.goto("/");
    await page.getByRole("button", { name: "Start" }).click();
    await page.getByRole("button", { name: "Select" }).first().click();
    await page.getByRole("button", { name: "Warrior", exact: true }).click();
    await waitForLab(page);
}

/**
 * A save from before the quest board (no `quests` field) in slot_a, holding
 * `game`, loaded with God mode on. Lands in town.
 */
export async function loadOldSave(page: Page, game: Record<string, unknown>): Promise<void> {
    await writeSettings(page, true);
    await page.addInitScript(
        (save) => {
            window.localStorage.setItem("slot_a", save);
        },
        JSON.stringify({ game: { character: "Warrior", saveSlot: "slot_a", coins: 0, ...game } })
    );
    await page.goto("/");
    await page.getByRole("button", { name: "Start", exact: true }).click();
    const dismissInstall = page.getByRole("button", { name: "Dismiss install banner" });
    if (await dismissInstall.isVisible()) await dismissInstall.click();
    await page.getByRole("button", { name: "Load", exact: true }).first().click();
    await waitForLab(page);
}

/** Walks up to the board and opens it with its action button. Returns the panel. */
export async function visitBoard(page: Page): Promise<Locator> {
    await lab(page).standAt("quest board");
    await page.getByTestId("poi-action").getByRole("button", { name: "Open" }).click();
    const board = page.locator("#quest-board");
    await expect(board).toBeVisible();
    return board;
}

/** In a game: taps the HUD's system button, then Settings. Returns the Progression group. */
export async function openProgressionInGame(page: Page): Promise<Locator> {
    const at = await lab(page).hudButton("system");
    await page.mouse.click(at.x, at.y);
    await page.getByRole("button", { name: "Settings" }).click();
    return page.getByRole("group", { name: "Progression" });
}

/** Sells the first gear item in the bags to the Merchant, then leaves the shop. */
export async function sellFirstItemToMerchant(page: Page): Promise<void> {
    await lab(page).standAt("merchant");
    await page.getByTestId("poi-action").getByRole("button", { name: "Enter" }).click();
    const shop = page.locator("#merchant");
    await expect(shop).toBeVisible();
    await page
        .getByRole("tablist", { name: "Buy or sell" })
        .getByRole("button", { name: "Sell" })
        .click();
    await page.getByRole("tab", { name: "Gear" }).click();
    await shop.locator('[data-testid="loot-grid"] > *').first().click();
    await shop.getByRole("button", { name: "Sell", exact: true }).click();
    await closePanel(page);
}

/** Saves are written as the game goes; reloads the page and loads slot 1 again. */
export async function reloadAndLoad(page: Page): Promise<void> {
    await page.reload();
    await page.getByRole("button", { name: "Start", exact: true }).click();
    const dismissInstall = page.getByRole("button", { name: "Dismiss install banner" });
    if (await dismissInstall.isVisible()) await dismissInstall.click();
    await page.getByRole("button", { name: "Load", exact: true }).first().click();
    await waitForLab(page);
}

/** Closes whichever town panel is open. */
export async function closePanel(page: Page): Promise<void> {
    await page.getByRole("button", { name: "X", exact: true }).first().click();
    await expect(page.locator('[data-testid="menu-container"]')).toHaveCount(0);
}

/** The milestone rows the board shows, top to bottom. */
export const boardRows = (board: Locator): Locator => board.getByRole("listitem");

/** The names of the milestones on the board, top to bottom. */
export async function shownMilestones(board: Locator): Promise<string[]> {
    const rows = await boardRows(board).allInnerTexts();
    return rows.map((text) => MILESTONES.find((m) => text.includes(m)) ?? text);
}

/** Old-save fields: `n` kills of a Forest species in the bestiary. */
export const forestKills = (n: number) => ({ bestiary: { boar: { kills: n, seenDrops: [] } } });

export { expect };
