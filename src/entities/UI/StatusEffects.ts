import type { GameObjects } from "phaser";

// A stat modifier is either a flat value or a function of the matching base
// stat (e.g. `(bs) => bs * 0.2`), resolved on read by the Effects engine (#639).
export type EffectValue = number | ((baseStat: number) => number);

// What Boons reads from a self-buff spell (Spell extends GameObjects.Sprite):
// its duration, live stat deltas and incoming-sustain multipliers.
export interface StatusEffect extends GameObjects.GameObject {
    name: string;
    duration: number;
    value: Record<string, EffectValue>;
    refreshDuration?(): void;
    // Its `atlas-icons` frame, shown in the HUD's buff row.
    icon_name?: string;
    // Player boons: incoming sustain only; never written into global stats.
    healingReceivedMultiplier?: number;
    shieldGainMultiplier?: number;
}
