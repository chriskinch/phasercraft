// Windup tuning for signature moves (#1170): the Combat lab's global and
// per-species multipliers, applied live, and the floor every windup keeps so
// the dash can always answer it (spec: never below dodge window + 0.3s).
// Applied from the Combat lab settings (lab/combatLab.ts applyLabSettings).

import { dashTuning } from "@config/dash";

export interface WindupTuning {
    global: number;
    species: Record<string, number>;
}

/** Reaction time a windup keeps on top of the dash's dodge window, in seconds. */
export const WINDUP_REACTION = 0.3;
let tuning: WindupTuning = { global: 1, species: {} };
let dodgeWindow: () => number = () => dashTuning().dodgeWindow;

export const windupTuning = (): WindupTuning => ({
    global: tuning.global,
    species: { ...tuning.species },
});

/** Sets part of the tuning; a species multiplier of 1 is removed. */
export function tuneWindups(change: Partial<WindupTuning>): void {
    const species = { ...tuning.species, ...change.species };
    for (const [id, mult] of Object.entries(species)) if (mult === 1) delete species[id];
    tuning = { global: change.global ?? tuning.global, species };
}

export function resetWindups(): void {
    tuning = { global: 1, species: {} };
}

/** What differs from the defaults, for Combat lab's Copy values; {} if nothing. */
export function windupChanges(): Partial<WindupTuning> {
    const out: Partial<WindupTuning> = {};
    if (tuning.global !== 1) out.global = tuning.global;
    if (Object.keys(tuning.species).length > 0) out.species = { ...tuning.species };
    return out;
}

/** Where the floor reads the dash's dodge window, in seconds (tests swap it). */
export function setDodgeWindowSource(source: () => number): void {
    dodgeWindow = source;
}

export const windupFloor = (): number => dodgeWindow() + WINDUP_REACTION;

/** A move's windup in seconds after the multipliers, never below the floor. */
export function effectiveWindup(base: number, species: string): number {
    const mult = tuning.global * (tuning.species[species] ?? 1);
    return Math.max(base * mult, windupFloor());
}
