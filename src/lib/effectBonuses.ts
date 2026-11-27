import { resolvePassives } from "./passives";
import type { PassiveResolverInput, ResolvedPassives } from "./passives";

// The duration + effect-strength seam (docs/specs/passives.md → Seams): the
// passive keys `effect_duration`, `healing_done` and `shield_strength`, read
// by the spell value / duration resolvers (spellValues.ts, levelScaling.ts).
// Pure and Phaser-free. Whole percent, no caps (maintainer, for now).

export interface EffectBonuses {
    // Added to the duration of the boons, DoTs/HoTs and CC the player's spells apply.
    durationPct: number;
    // Added to the healing the player's spells produce (not regen or lifesteal).
    healingPct: number;
    // Added to the shields (absorbs) the player's spells create.
    shieldPct: number;
}

export const NO_EFFECT_BONUSES: Readonly<EffectBonuses> = Object.freeze({
    durationPct: 0,
    healingPct: 0,
    shieldPct: 0,
});

export const effectBonuses = (mods: ResolvedPassives["mods"]): EffectBonuses => ({
    durationPct: mods.effect_duration ?? 0,
    healingPct: mods.healing_done ?? 0,
    shieldPct: mods.shield_strength ?? 0,
});

// Read on every cast and heal, so memoised on the resolver's inputs (store
// slices are replaced, never mutated, on change).
let memo: { input: PassiveResolverInput; bonuses: EffectBonuses } | undefined;
const sameInput = (a: PassiveResolverInput, b: PassiveResolverInput): boolean =>
    a.passiveLoadout === b.passiveLoadout &&
    a.learnedPassives === b.learnedPassives &&
    a.abilityLoadout === b.abilityLoadout &&
    a.character === b.character &&
    a.ascension === b.ascension;

// The active passives' effect bonuses for a game state; none for a state
// without a passive loadout (a partial test or pre-load state).
export const resolveEffectBonuses = (input: PassiveResolverInput | undefined): EffectBonuses => {
    if (!input?.passiveLoadout || !input.learnedPassives) return NO_EFFECT_BONUSES;
    if (memo && sameInput(memo.input, input)) return memo.bonuses;
    const bonuses = effectBonuses(resolvePassives(input).mods);
    memo = { input, bonuses };
    return bonuses;
};

// What a spell value is: healing and shields scale by their effect strength;
// anything else (damage) is untouched here.
export type EffectStrengthKind = "healing" | "shield";

// The multiplier on a healing or shield amount: e.g. a heal at +15% → ×1.15.
export const effectStrengthMultiplier = (
    kind: EffectStrengthKind | undefined,
    bonuses: Partial<EffectBonuses>
): number =>
    kind === "healing"
        ? 1 + (bonuses.healingPct ?? 0) / 100
        : kind === "shield"
          ? 1 + (bonuses.shieldPct ?? 0) / 100
          : 1;
