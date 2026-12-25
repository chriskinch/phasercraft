import { readSettings } from "@services/settingsStorage";
// The player's dash (#1168, combat epic #1167): one burst toward the pointer
// (desktop) or along the current move (touch) that dodges telegraphed enemy
// moves. Every class uses these numbers for now; a class can later swap in its
// own dash through `dashBehaviourFor` (entities/Player/Dash.ts).
//
// PROVISIONAL: Chris tunes these in the Combat lab playtest (#1169), then the
// playtested values replace them here.

export interface DashTuning {
    /** World px covered by one dash. */
    distance: number;
    /** Seconds the dash takes. */
    duration: number;
    /** Seconds from the dash's start during which telegraphed hits miss. */
    dodgeWindow: number;
    /** Seconds before the dash can be used again (one charge). */
    cooldown: number;
}

export const DASH_DEFAULTS: Readonly<DashTuning> = Object.freeze({
    distance: 120,
    duration: 0.15,
    dodgeWindow: 0.2,
    cooldown: 4,
});

let overrides: Partial<DashTuning> = {};

/** The tuning in effect: the defaults with any Combat lab override on top. */
export function dashTuning(): DashTuning {
    return { ...DASH_DEFAULTS, ...overrides };
}

/** Combat lab (God mode only): override part of the tuning, live. */
export function setDashOverrides(next: Partial<DashTuning>): void {
    const clean: Partial<DashTuning> = {};
    for (const key of Object.keys(next) as (keyof DashTuning)[]) {
        const value = next[key];
        if (typeof value === "number" && Number.isFinite(value) && value >= 0) clean[key] = value;
    }
    overrides = { ...overrides, ...clean };
}

/** Drops every override: back to the defaults. */
export function clearDashOverrides(): void {
    overrides = {};
}

// The player-facing dash waits on its redesign (Chris, 2026-12-25: shorter,
// dust puff, a dash pose, a new button). Until then it works only in God mode,
// where the Combat lab and its tests use it.
export function dashUnlocked(): boolean {
    return readSettings().godMode === true;
}
