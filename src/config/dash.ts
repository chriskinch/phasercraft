// The player's dash (#1168, combat epic #1167): one burst toward the pointer
// (desktop) or along the current move (touch) that dodges telegraphed enemy
// moves. Every class uses these numbers for now; a class can later swap in its
// own dash through `dashBehaviourFor` (entities/Player/Dash.ts).
//
// PROVISIONAL (#1207 start: 96px in 0.10s, was 120px in 0.15s): Chris tunes these in the Combat lab playtest (#1169), then the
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
    distance: 96,
    duration: 0.1,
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
