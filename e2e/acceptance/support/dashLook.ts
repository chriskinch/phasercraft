import type { Page } from "@playwright/test";
import type { Point } from "./combat";

// Helpers for the dash redesign (#1207): the lean frame and the dust puffs.
// They extend the Combat lab's in-page API (`window.__combatLab`, God mode
// only); the build PR implements these methods.

/** What the player's sprite is showing right now. */
export interface HeroPose {
    /** "dash" while the lean frame is up; anything else otherwise. */
    frame: "dash" | "idle" | "walk" | "other";
    /** True when the sprite faces left (the frame is mirrored). */
    facingLeft: boolean;
}

/** One puff of dash dust, in world px. */
export interface DustPuff extends Point {
    /** "start" kicks back from the feet; "end" is the small landing puff. */
    kind: "start" | "end";
}

declare module "./combat" {
    interface CombatLabApi {
        heroPose(): HeroPose;
        /** Every dust puff since the last clearDust(), oldest first. */
        dust(): DustPuff[];
        clearDust(): void;
    }
}

export const heroPose = (page: Page): Promise<HeroPose> =>
    page.evaluate(() => window.__combatLab!.heroPose());

export const dust = (page: Page): Promise<DustPuff[]> =>
    page.evaluate(() => window.__combatLab!.dust());

export const clearDust = (page: Page): Promise<void> =>
    page.evaluate(() => window.__combatLab!.clearDust());

/** Polls the hero's frame until the dash's lean shows, up to the dash's length. */
export async function sawLean(page: Page, withinSeconds: number): Promise<HeroPose | null> {
    const until = Date.now() + withinSeconds * 1000 + 250;
    while (Date.now() < until) {
        const pose = await heroPose(page);
        if (pose.frame === "dash") return pose;
    }
    return null;
}
