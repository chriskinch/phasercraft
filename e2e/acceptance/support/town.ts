import { expect, type Page } from "@playwright/test";

// Domain helpers for acceptance specs about the town (goals epic #1150).
//
// Specs talk about buildings, their doors, their name labels and the player,
// never about scenes, sprites or map layers. The game side is the goals epic's
// shared seam, `window.__progressionLab` (God mode only, src/store/progressionLab.ts),
// whose `town` member is this file's `TownApi`. Build PRs implement it; these
// helpers and the specs that use them do not change.

export interface Point {
    x: number;
    y: number;
}

/** A box in world px. */
export interface Box {
    left: number;
    top: number;
    right: number;
    bottom: number;
}

/** A building the player can use, by the point they stand on to use it. */
export interface Building {
    /** The building's name, as its label shows it. */
    name: string;
    /** Where the player stands to use it (world px). */
    door: Point;
}

/** A name label floating over a building. */
export interface Label {
    /** The name it shows. */
    name: string;
    /** Extra line under the name, if any (e.g. the altar's "Reach level 50"). */
    note?: string;
    /** Where it is drawn, name and note together (world px). */
    box: Box;
    /** Drawn this frame (not hidden, not transparent). */
    visible: boolean;
}

/** What `window.__progressionLab.town` offers while God mode is on. */
export interface TownApi {
    /** True once the town is running with the player in it. */
    ready(): boolean;
    /** Every building the player can use: shops, the altar and the gate. */
    buildings(): Building[];
    /** Every building name label in the town. */
    labels(): Label[];
    /** Moves the player to `point` (world px), as if they had walked there. */
    placePlayer(point: Point): void;
    /** World point → page (CSS px) point. */
    toScreen(point: Point): Point;
}

/**
 * The part of `window.__progressionLab` these specs use. Read through a cast
 * (`window as unknown as WithTown`) so this file does not clash with the base
 * seam's own type.
 */
export interface WithTown {
    __progressionLab?: { town?: TownApi };
}

const SETTINGS_KEY = "settings";

/** A new Warrior standing in town, with God mode on. */
export async function enterTown(page: Page): Promise<void> {
    await page.addInitScript((key) => {
        window.localStorage.setItem(
            key,
            JSON.stringify({ godMode: true, startLocation: "default" })
        );
    }, SETTINGS_KEY);
    await page.goto("/");
    await page.getByRole("button", { name: "Start" }).click();
    await page.getByRole("button", { name: "Select" }).first().click();
    await page.getByRole("button", { name: "Warrior", exact: true }).click();
    await page.waitForFunction(
        () => (window as unknown as WithTown).__progressionLab?.town?.ready() === true
    );
}

export const buildings = (page: Page): Promise<Building[]> =>
    page.evaluate(() => (window as unknown as WithTown).__progressionLab!.town!.buildings());

export const labels = (page: Page): Promise<Label[]> =>
    page.evaluate(() => (window as unknown as WithTown).__progressionLab!.town!.labels());

/** The label showing `name`; fails the scenario if there is none or several. */
export async function labelOf(page: Page, name: string): Promise<Label> {
    const [label, ...rest] = (await labels(page)).filter((l) => l.name === name);
    if (!label || rest.length) {
        throw new Error(`expected one "${name}" label, found ${rest.length + (label ? 1 : 0)}`);
    }
    return label;
}

/** Puts the player on `point` and lets a couple of frames draw. */
export async function standAt(page: Page, point: Point): Promise<void> {
    await page.evaluate(
        (p) => (window as unknown as WithTown).__progressionLab!.town!.placePlayer(p),
        point
    );
    await page.waitForTimeout(150);
}

/** A world box in page (CSS px) coordinates. */
export async function onScreen(page: Page, box: Box): Promise<Box> {
    return page.evaluate((b) => {
        const a = (window as unknown as WithTown).__progressionLab!.town!.toScreen({
            x: b.left,
            y: b.top,
        });
        const z = (window as unknown as WithTown).__progressionLab!.town!.toScreen({
            x: b.right,
            y: b.bottom,
        });
        return { left: a.x, top: a.y, right: z.x, bottom: z.y };
    }, box);
}

export const overlaps = (a: Box, b: Box): boolean =>
    a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

export const centreX = (b: Box): number => (b.left + b.right) / 2;

export { expect };
