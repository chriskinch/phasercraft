import { expect, type Page } from "@playwright/test";

// Domain helpers for acceptance specs about fights (combat epic #1167).
//
// Specs talk about the player, enemies, dashes and Combat lab, never about
// scenes or sprites. The game side is the Combat lab's own in-page API,
// `window.__combatLab`, which exists only while God mode is on: the Combat lab
// Settings tools call the same API. Build PRs implement `CombatLabApi`; these
// helpers and the specs that use them do not change.

export interface Point {
    x: number;
    y: number;
}

/** The dash's tuning, in world px and seconds. */
export interface DashTuning {
    distance: number;
    duration: number;
    dodgeWindow: number;
    cooldown: number;
}

export interface PlayerState extends Point {
    health: number;
    /** A cast in progress (not yet released). */
    casting: boolean;
    /** A channelled spell running. */
    channelling: boolean;
}

/** What the game exposes on `window.__combatLab` while God mode is on. */
export interface CombatLabApi {
    /** True once a biome is running with the player in it. */
    ready(): boolean;
    player(): PlayerState;
    /** The dash tuning in effect, after any Combat lab override. */
    dash(): DashTuning;
    /** Overrides part of the dash tuning, as the Combat lab sliders do. */
    tuneDash(tuning: Partial<DashTuning>): void;
    /** Pauses (true) or resumes (false) every enemy's decisions. */
    freezeAI(frozen: boolean): void;
    /** World point → page (CSS px) point, for aiming with the mouse. */
    toScreen(point: Point): Point;
    /** Moves the player to open ground: `clear` px free to the east (the dash lane), and at least 100px free all round. */
    placeInOpen(clear: number): Point;
    /** Moves the player `gap` px from a wall; returns a point beyond the wall. */
    placeFacingWall(gap: number): { player: Point; beyond: Point };
    /** Applies a control effect to the player for `seconds`. */
    controlPlayer(effect: "stun" | "root", seconds: number): void;
    /** Starts one of the player's spells: a cast, or a channelled spell. */
    startSpell(kind: "cast" | "channel"): void;
    /** Spawns an enemy of `species` next to the player, already attacking. */
    spawnAttacker(species: string): void;
    /** Spawns the practice dummy `distance` px from the player. */
    spawnDummy(distance: number): Point;
    /** Seconds until the dummy's next slam lands. */
    dummyNextSlam(): number;
    /** Live enemies' positions. */
    enemies(): Point[];
}

declare global {
    interface Window {
        __combatLab?: CombatLabApi;
    }
}

const SETTINGS_KEY = "settings";

/** Opens the game at the main menu, with God mode on or off. */
export async function openGame(page: Page, godMode = true): Promise<void> {
    await page.addInitScript(
        ([key, god]) => {
            window.localStorage.setItem(
                key,
                JSON.stringify({ godMode: god, startLocation: god ? "combat" : "default" })
            );
        },
        [SETTINGS_KEY, godMode] as const
    );
    await page.goto("/");
    await expect(page.getByRole("button", { name: "Start" })).toBeVisible();
}

/** From the main menu: a new Warrior, straight into a fight (Combat start). */
export async function startFight(page: Page): Promise<void> {
    // Leave Settings (its X returns to the main menu) if it is open.
    if (await page.locator("#settings").isVisible()) {
        await page.getByRole("button", { name: "X", exact: true }).first().click();
    }
    await page.getByRole("button", { name: "Start" }).click();
    await page.getByRole("button", { name: "Select" }).first().click();
    await page.getByRole("button", { name: "Warrior", exact: true }).click();
    await page.waitForFunction(() => window.__combatLab?.ready() === true);
}

/** God mode on, in a fight. */
export async function enterCombatLab(page: Page): Promise<void> {
    await openGame(page, true);
    await startFight(page);
}

export const player = (page: Page): Promise<PlayerState> =>
    page.evaluate(() => window.__combatLab!.player());

export const dashTuning = (page: Page): Promise<DashTuning> =>
    page.evaluate(() => window.__combatLab!.dash());

/** Desktop dash: point the mouse at `toward` (world) and press Space. */
export async function dashToward(page: Page, toward: Point): Promise<void> {
    const screen = await page.evaluate((p) => window.__combatLab!.toScreen(p), toward);
    await page.mouse.move(screen.x, screen.y);
    await page.keyboard.press("Space");
}

/** Waits out a dash (its duration plus a frame or two of slack). */
export async function settle(page: Page, seconds: number): Promise<void> {
    await page.waitForTimeout(seconds * 1000 + 100);
}

export const distance = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);

/** Unit step from `a` toward `b`, scaled to `length`. */
export function toward(a: Point, b: Point, length: number): Point {
    const d = distance(a, b) || 1;
    return { x: a.x + ((b.x - a.x) / d) * length, y: a.y + ((b.y - a.y) / d) * length };
}

/** From the main menu: the Settings screen's Combat lab group. */
export async function openCombatLab(page: Page) {
    await page.getByRole("button", { name: "Settings" }).click();
    return page.getByRole("group", { name: "Combat lab" });
}

export { expect };
