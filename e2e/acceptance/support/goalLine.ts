import { expect, type Locator, type Page } from "@playwright/test";
import { dieAndRestart, goTo, haul } from "./haul";

// Domain helpers for acceptance specs about the HUD goal line (#1160, goals
// epic #1150).
//
// The goal line is part of the React HUD, so specs read and tap it like any
// other button. Game state is set the way the other goals specs set it: a
// seeded save for level, bosses and ascension, the quest board's milestone
// control (#1165) for milestones, and a real death for a dropped haul (#1164).
// Those controls live on `window.__progressionLab` (God mode only) and are
// built by their own features; this file reads them through a cast so it adds
// nothing to their declarations. The goal line adds no seam methods.

type MilestoneState = "open" | "done" | "paid";
type BiomeId = "forest" | "desert" | "tundra";

/** The parts of `window.__progressionLab` these specs use. */
interface GoalLabApi {
    // Biome unlocks (#1155)
    inTown(): boolean;
    // Quest board (#1165)
    setQuest(milestone: number, state: MilestoneState): void;
}

type LabWindow = Window & { __progressionLab?: GoalLabApi };

const SETTINGS_KEY = "settings";
const SLOT = "slot_a";

/** The 14 quest board milestones, in ladder order, as the board names them. */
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

/** A compass point, as the goal line names a boss's direction. */
export const COMPASS = "(north|northeast|east|southeast|south|southwest|west|northwest)";

/** What a seeded save holds beyond a plain Warrior. */
export interface SaveProgress {
    level?: number;
    /** Biomes the player may travel to, e.g. ["forest", "desert"]. */
    unlocked?: BiomeId[];
    /** Boss kills per biome, e.g. { forest: 1 }. */
    bossKills?: Partial<Record<BiomeId, number>>;
    /** True for a character who has ascended (Warrior × Warrior, Knight). */
    ascended?: boolean;
}

/** XP needed to go from `level` to the next (src/lib/playerLevel.ts). */
const xpForLevel = (level: number): number => level * level + level * 10;

/** Total XP a character at the start of `level` holds. */
function xpToReach(level: number): number {
    let total = 0;
    for (let l = 1; l < level; l++) total += xpForLevel(l);
    return total;
}

function saveFor(progress: SaveProgress) {
    const level = progress.level ?? 1;
    return {
        game: {
            character: "Warrior",
            saveSlot: SLOT,
            coins: 0,
            // The player's level is worked out from this on spawn; a save
            // without it ends up at level 100.
            xp: xpToReach(level),
            level: { currentLevel: level, xpRemaining: 0, toNextLevel: xpForLevel(level) },
            unlockedBiomes: progress.unlocked ?? ["forest"],
            bossKills: progress.bossKills ?? {},
            ascension: progress.ascended ? { class: "knight", second: "Warrior" } : null,
        },
    };
}

async function seed(page: Page, godMode: boolean, save?: unknown): Promise<void> {
    await page.addInitScript(
        ([key, god, slot, seeded]) => {
            window.localStorage.setItem(
                key,
                JSON.stringify({ godMode: god, startLocation: "default" })
            );
            if (seeded) window.localStorage.setItem(slot, JSON.stringify(seeded));
        },
        [SETTINGS_KEY, godMode, SLOT, save ?? null] as const
    );
    await page.goto("/");
    await expect(page.getByRole("button", { name: "Start" })).toBeVisible();
    const dismiss = page.getByRole("button", { name: "Dismiss install banner" });
    if (await dismiss.isVisible()) await dismiss.click();
}

async function waitInTown(page: Page): Promise<void> {
    await page.waitForFunction(() => (window as LabWindow).__progressionLab?.inTown() === true);
}

/** God mode on (or off): a brand-new Warrior standing in town. */
export async function newCharacterInTown(page: Page, godMode = true): Promise<void> {
    await seed(page, godMode);
    await page.getByRole("button", { name: "Start" }).click();
    await page.getByRole("button", { name: "Select" }).first().click();
    await page.getByRole("button", { name: "Warrior", exact: true }).click();
    if (godMode) await waitInTown(page);
}

/** God mode on: loads a Warrior save holding `progress`, standing in town. */
export async function loadCharacter(page: Page, progress: SaveProgress): Promise<void> {
    await seed(page, true, saveFor(progress));
    await page.getByRole("button", { name: "Start" }).click();
    await page.getByRole("button", { name: "Load", exact: true }).first().click();
    await waitInTown(page);
}

/** The goal line under the level on the HUD. */
export const goalLine = (page: Page): Locator => page.getByTestId("goal-line");

/** Sets milestones (1–14), as the Progression group's milestone rows do. */
export async function setMilestones(
    page: Page,
    milestones: number[],
    state: MilestoneState
): Promise<void> {
    for (const m of milestones) {
        await page.evaluate(
            ([n, s]) =>
                (window as LabWindow).__progressionLab!.setQuest(n as number, s as MilestoneState),
            [m, state] as const
        );
    }
}

/** Every milestone 1 to `last`. */
export const upTo = (last: number): number[] => Array.from({ length: last }, (_, i) => i + 1);

/** Asserts the goal line is only its small tab, naming no goal. */
export async function expectMinimised(page: Page): Promise<void> {
    await expect(goalLine(page)).toBeVisible();
    await expect(goalLine(page)).toHaveAttribute("aria-expanded", "false");
    await expect(goalLine(page)).not.toContainText(/forest|milestone|reward|defeat|recover/i);
}

/** Travels through the gate to `biome` and waits until the player stands in it. */
export const travelTo = (page: Page, biome: BiomeId): Promise<void> => goTo(page, biome);

/** In a biome: picks up `coins`, dies, and is back in town with that haul dropped. */
export async function dieWithCoins(page: Page, coins: number): Promise<void> {
    await haul(page, "pickUp", { coins });
    await dieAndRestart(page);
    expect(await haul(page, "satchel")).not.toBeNull();
}

export { expect };
