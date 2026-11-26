import type { DamageSource } from "@entities/Enemy/events";
import { resolvePassives } from "./passives";
import type { PassiveResolverInput, ResolvedPassives } from "./passives";

// The combat-extras seam (docs/specs/passives.md → Seams): the passive keys
// `crit_damage`, `lifesteal`, `damage_reduction` and `thorns`, applied in the
// player's hit/damage path. Pure and Phaser-free; Player and Enemy feed it the
// store's game state. Whole percent, no caps (maintainer, for now). Additive
// with spell effects (Harmony, Sanguine Pact, Retaliation), never replacing.

export interface CombatExtras {
    // Bonus on top of the crit multiplier: a crit deals ×(1 + critDamage/100) more.
    critDamage: number;
    // Share of player-owned damage dealt healed back.
    lifesteal: number;
    // Share of incoming enemy damage removed, after defence.
    damageReduction: number;
    // Share of an incoming melee hit's raw power reflected at the attacker.
    thorns: number;
}

export const NO_COMBAT_EXTRAS: Readonly<CombatExtras> = Object.freeze({
    critDamage: 0,
    lifesteal: 0,
    damageReduction: 0,
    thorns: 0,
});

export const combatExtras = (mods: ResolvedPassives["mods"]): CombatExtras => ({
    critDamage: mods.crit_damage ?? 0,
    lifesteal: mods.lifesteal ?? 0,
    damageReduction: mods.damage_reduction ?? 0,
    thorns: mods.thorns ?? 0,
});

// Resolved on every hit, so memoised on the resolver's inputs (store slices
// are replaced, never mutated, on change).
let memo: { input: PassiveResolverInput; extras: CombatExtras } | undefined;
const sameInput = (a: PassiveResolverInput, b: PassiveResolverInput): boolean =>
    a.passiveLoadout === b.passiveLoadout &&
    a.learnedPassives === b.learnedPassives &&
    a.abilityLoadout === b.abilityLoadout &&
    a.character === b.character &&
    a.ascension === b.ascension;

// The active passives' combat extras for a game state; none for a state
// without a passive loadout (a partial test or pre-load state).
export const resolveCombatExtras = (input: PassiveResolverInput | undefined): CombatExtras => {
    if (!input?.passiveLoadout || !input.learnedPassives) return NO_COMBAT_EXTRAS;
    if (memo && sameInput(memo.input, input)) return memo.extras;
    const extras = combatExtras(resolvePassives(input).mods);
    memo = { input, extras };
    return extras;
};

// Player-owned damage for the extras: weapon, spells, their DoTs and thorns.
// Minion hits are the minion's own, so they neither lifesteal nor take crit damage.
export const isPlayerOwned = (source: DamageSource): boolean => source.kind !== "minion";

// The crit multiplier with crit damage: e.g. the ×1.5 crit at +20% → ×1.8.
export const critDamageMultiplier = (critDamage: number): number => 1 + critDamage / 100;

// Health healed back from `amount` of damage dealt (health actually removed).
export const lifestealHeal = (amount: number, lifesteal: number): number =>
    lifesteal > 0 && amount > 0 ? (amount * lifesteal) / 100 : 0;

// An enemy hit's damage to the player: defence first, then damage reduction
// on what is left, rounded up once; never below 0. With no reduction this is
// the pre-passives formula, ceil(power × 100 / (100 + defence)).
export const mitigateIncoming = (power: number, defence: number, damageReduction: number): number =>
    Math.max(0, Math.ceil(power * (100 / (100 + defence)) * (1 - damageReduction / 100)));

// Thorns damage for an incoming hit: a share of its raw power (before defence
// and damage reduction), rounded up as Retaliation's reflect is.
export const thornsDamage = (power: number, thorns: number): number =>
    thorns > 0 && power > 0 ? Math.ceil((power * thorns) / 100) : 0;
