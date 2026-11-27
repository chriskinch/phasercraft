import { ABILITY_SLOTS, PASSIVE_DEFS, PASSIVE_TIERS, STAT_NAMES } from "@/types/game";
import type { PassiveStat, PassiveTier, PassiveType, SpellType } from "@/types/game";
import type { AnySchool } from "@/config/classes";
import { RARITY_COLOR } from "./lootRarity";
import { passiveSchool } from "./passiveStatus";

// The shared passive formatter (docs/specs/passives.md → Screens): the text the
// passive card, the scroll tooltip and the Arcanum show. Pure and Phaser-free.

// Each tier's colour: the gear quality colours (fine = uncommon).
export const PASSIVE_TIER_COLOR: Record<PassiveTier, string> = {
    common: RARITY_COLOR.common,
    fine: RARITY_COLOR.uncommon,
    rare: RARITY_COLOR.rare,
    epic: RARITY_COLOR.epic,
    legendary: RARITY_COLOR.legendary,
};

const TIER_NAME: Record<PassiveTier, string> = {
    common: "Common",
    fine: "Fine",
    rare: "Rare",
    epic: "Epic",
    legendary: "Legendary",
};

export const PASSIVE_STAT_LABEL: Record<PassiveStat, string> = {
    attack_power: "Attack Power",
    attack_speed: "Attack Speed",
    magic_power: "Magic Power",
    critical_chance: "Crit Chance",
    speed: "Speed",
    defence: "Defence",
    health_max: "Max Health",
    health_regen_rate: "Regen Rate",
    health_regen_value: "Health Regen",
    effect_duration: "Effect Duration",
    healing_done: "Healing Done",
    shield_strength: "Shield Strength",
    resource_regen: "Resource Regen",
    resource_max: "Max Resource",
    cost_reduction: "Cost Reduction",
    cooldown_reduction: "Cooldown Reduction",
    crit_damage: "Crit Damage",
    lifesteal: "Lifesteal",
    damage_reduction: "Damage Reduction",
    thorns: "Thorns",
    cc_reduction: "CC Reduction",
};

// One stat line: whole percent, except crit chance, which is in points
// ("+6% Magic Power", "+2 Crit Chance").
export const passiveStatLine = (stat: PassiveStat, value: number): string => {
    const sign = value < 0 ? "−" : "+";
    const unit = stat === STAT_NAMES.CRITICAL_CHANCE ? "" : "%";
    return `${sign}${Math.abs(value)}${unit} ${PASSIVE_STAT_LABEL[stat]}`;
};

export interface PassiveText {
    name: string;
    tier: PassiveTier;
    // "Legendary passive"; the card adds " · <school badge>".
    tierLabel: string;
    color: string;
    // The school it is gated on (epic: its own, legendary: its ability's).
    school: AnySchool | null;
    statLines: string[];
    // The augment text of an epic or legendary (a stat passive's `effect` is
    // its stat lines, already in `statLines`).
    augment: string | null;
    // The named ability a legendary augments.
    ability: SpellType | null;
}

export const formatPassive = (id: PassiveType): PassiveText => {
    const def = PASSIVE_DEFS[id];
    const statLines = (Object.entries(def.stats) as [PassiveStat, number | undefined][])
        .filter((entry): entry is [PassiveStat, number] => typeof entry[1] === "number")
        .map(([stat, value]) => passiveStatLine(stat, value));
    return {
        name: def.name,
        tier: def.tier,
        tierLabel: `${TIER_NAME[def.tier]} passive`,
        color: PASSIVE_TIER_COLOR[def.tier],
        school: passiveSchool(id),
        statLines,
        augment: def.tier === "epic" || def.tier === "legendary" ? def.effect : null,
        ability: def.tier === "legendary" ? def.ability : null,
    };
};

// Picker order: legendary → common, then by name.
export const passivePickerOrder = (ids: readonly PassiveType[]): PassiveType[] => {
    const rank = (id: PassiveType) => PASSIVE_TIERS.indexOf(PASSIVE_DEFS[id].tier);
    return [...ids].sort(
        (a, b) => rank(b) - rank(a) || PASSIVE_DEFS[a].name.localeCompare(PASSIVE_DEFS[b].name)
    );
};

// How many passive slots are open. All 5 for now; the level rule (one slot at
// L10/20/30/40/50) lands in F8 and replaces this.
export const unlockedPassiveSlots = (): number => ABILITY_SLOTS;
