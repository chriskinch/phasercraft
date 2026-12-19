import { spellCooldown } from "@/types/game";
import type { SpellCost } from "@/types/game";

const RESOURCES: readonly (keyof SpellCost)[] = ["rage", "mana", "energy"];

// The SpellCost key a cast charges for the player's resource. Player stats
// store it capitalised ("Rage", following ascension); SpellCost keys and the
// Phaser resource's `name` (which Spell charges, see Spell.rebindResource) are
// lowercase. Unknown / missing → mana, as before.
export const costResource = (type: string | undefined): keyof SpellCost =>
    RESOURCES.find((r) => r === type?.toLowerCase()) ?? "mana";

// Passive cost / cooldown seam (docs/specs/passives.md → Data model): the
// resolved `cost_reduction` and `cooldown_reduction` mods, in whole percent.
// Summed across passives, no caps; the result never goes below 0.
export interface SpellCostMods {
    cost_reduction?: number;
    cooldown_reduction?: number;
    // Flat seconds on the base cooldown, before the % cut (Cyclone).
    cooldown_add_sec?: number;
}

// The cost mods of a spell with its school's bonuses (`schoolBonuses`, exact
// school): the school's cost reduction (Resonance) adds to the passives'
// `cost_reduction`, one reduction through `reducedCost`. Shared by the runtime
// (Spell) and the cards (spellPreview).
export const schoolCostMods = (
    mods: SpellCostMods,
    bonuses: { costReductionPct?: number }
): SpellCostMods =>
    bonuses.costReductionPct
        ? { ...mods, cost_reduction: (mods.cost_reduction ?? 0) + bonuses.costReductionPct }
        : mods;

// A mana / rage / energy cost less `reduction`%. Rounded down to a whole
// point: Resource.setValue rounds the pool up after a cast, so a fractional
// cost already charges its floor; rounding here keeps the readiness check and
// the card in step with what is charged. Health costs (Sanguine Pact's
// `hpCost`) never come through here (maintainer: not reduced).
export const reducedCost = (cost: number, reduction = 0): number =>
    Math.max(0, Math.floor((cost * (100 - reduction)) / 100));

// A health cost (HP) less its school's health-cost reduction (`schoolBonuses`,
// exact school; Hunger), never negative. The one cut a health cost takes:
// `cost_reduction` stays mana / rage / energy only. Not rounded: health costs
// are already fractional once level-scaled. Shared by the runtime (e.g. Blood
// Furnace's drain) and the cards (spellPreview).
export const reducedHealthCost = (
    cost: number,
    bonuses: { healthCostReductionPct?: number } = {}
): number => Math.max(0, (cost * (100 - (bonuses.healthCostReductionPct ?? 0))) / 100);

// A cooldown (s) less `reduction`%, never negative. Not rounded.
export const reducedCooldown = (cooldown: number, reduction = 0): number =>
    Math.max(0, (cooldown * (100 - reduction)) / 100);

// The cost a cast of `def` charges in `resource` (any case) with the passives'
// mods. Shared by the runtime (Spell) and the cards.
export const spellCostFor = (
    def: { cost: SpellCost },
    resource: string | undefined,
    mods: SpellCostMods = {}
): number => reducedCost(def.cost[costResource(resource)], mods.cost_reduction);

// The cooldown of `def` for `resource` (energyCooldown for energy) with the
// passives' mods. Shared by the runtime (Spell.effectiveCooldown) and the cards.
export const spellCooldownFor = (
    def: { cooldown: number; energyCooldown?: number },
    resource: string | undefined,
    mods: SpellCostMods = {}
): number =>
    reducedCooldown(
        spellCooldown(def, resource ?? "mana") + (mods.cooldown_add_sec ?? 0),
        mods.cooldown_reduction
    );
