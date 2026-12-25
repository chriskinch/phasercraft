import { DASH_DEFAULTS, type DashTuning } from "@config/dash";

// The Combat lab's tunable values (#1169): slider ranges for the Settings
// screen, and the "Copy values" payload of what differs from the defaults.

export interface SliderSpec<K extends string> {
    key: K;
    label: string;
    min: number;
    max: number;
    step: number;
    unit: "px" | "s";
}

export const DASH_SLIDERS: SliderSpec<keyof DashTuning>[] = [
    { key: "distance", label: "Dash distance", min: 40, max: 400, step: 10, unit: "px" },
    { key: "duration", label: "Dash duration", min: 0.05, max: 0.6, step: 0.01, unit: "s" },
    { key: "dodgeWindow", label: "Dodge window", min: 0, max: 1, step: 0.05, unit: "s" },
    { key: "cooldown", label: "Dash cooldown", min: 0.5, max: 10, step: 0.5, unit: "s" },
];

/** The practice dummy's slam windup slider; its default is DUMMY_DEFAULTS.windup. */
export const DUMMY_WINDUP_SLIDER: SliderSpec<"windup"> = {
    key: "windup",
    label: "Slam windup",
    min: 0.3,
    max: 2,
    step: 0.05,
    unit: "s",
};

/** Rounds `value` to the slider's step (range inputs report e.g. "0.15000000000000002"). */
export function snap(value: number, step: number): number {
    const decimals = Math.max(0, -Math.floor(Math.log10(step)) + 1);
    return Number((Math.round(value / step) * step).toFixed(decimals));
}

/** Drops values equal to their default, so only real changes are kept. */
export function changedDash(overrides: Partial<DashTuning>): Partial<DashTuning> {
    const changed: Partial<DashTuning> = {};
    for (const key of Object.keys(overrides) as (keyof DashTuning)[]) {
        const value = overrides[key];
        if (typeof value !== "number" || !Number.isFinite(value)) continue;
        if (Math.abs(value - DASH_DEFAULTS[key]) < 1e-9) continue;
        changed[key] = value;
    }
    return changed;
}

/**
 * The Copy values payload: every changed tuning value, grouped by what it
 * tunes (`{ dash: { cooldown: 2 } }`), or `{}` when nothing changed. Ready to
 * paste into a PR or the combat spec.
 */
export function copyPayload(overrides: Partial<DashTuning>): Record<string, unknown> {
    const dash = changedDash(overrides);
    return Object.keys(dash).length ? { dash } : {};
}
