import type { Page } from "@playwright/test";

// Domain helpers for hit feedback and lingering status effects (#1226, combat
// epic #1167). They extend the Combat lab's in-page API (`window.__combatLab`,
// God mode only) by interface merging, as ./telegraph does. Build PRs implement
// these members; these helpers and the specs that use them do not change.

/** Lingering effects that show a pixel overlay on whoever has them. */
export type StatusKind =
    | "stun"
    | "root"
    | "slow"
    | "frozen"
    | "burn"
    | "poison"
    | "bleed"
    | "weaken";

/** Where on the sprite an overlay sits. */
export type Anchor = "head" | "feet" | "body";

/** One hit effect, seen since the last clearFx(). */
export interface HitFx {
    /** "flash": the sprite flashes white; "burst": shards and a ring from the contact point. */
    kind: "flash" | "burst";
    /** "player", or the id of the enemy it played on. */
    target: "player" | number;
}

/** An overlay showing on the player right now. */
export interface StatusFx {
    kind: StatusKind;
    anchor: Anchor;
}

declare module "./combat" {
    interface CombatLabApi {
        /** Hit effects played since the last clearFx(), oldest first. */
        hitFx(): HitFx[];
        /** Combat text (damage numbers, "Stunned" and the like) shown over the player since the last clearFx(). */
        playerTexts(): string[];
        /** Forgets the hit effects and combat text seen so far. */
        clearFx(): void;
        /** Status overlays showing on the player now. */
        statusFx(): StatusFx[];
        /** Gives the player a lingering effect for `seconds`, as an enemy would. */
        afflictPlayer(kind: StatusKind, seconds: number): void;
    }
}

export const hitFx = (page: Page): Promise<HitFx[]> =>
    page.evaluate(() => window.__combatLab!.hitFx());

export const playerTexts = (page: Page): Promise<string[]> =>
    page.evaluate(() => window.__combatLab!.playerTexts());

export const clearFx = (page: Page): Promise<void> =>
    page.evaluate(() => window.__combatLab!.clearFx());

export const statusFx = (page: Page): Promise<StatusFx[]> =>
    page.evaluate(() => window.__combatLab!.statusFx());

export const afflictPlayer = (page: Page, kind: StatusKind, seconds: number): Promise<void> =>
    page.evaluate(([k, s]) => window.__combatLab!.afflictPlayer(k, s), [kind, seconds] as const);

/** The kinds of overlay showing on the player now. */
export const statusKinds = async (page: Page): Promise<StatusKind[]> =>
    (await statusFx(page)).map((s) => s.kind);
