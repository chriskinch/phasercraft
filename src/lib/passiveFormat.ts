import { ABILITY_SLOTS, PASSIVE_DEFS } from "@/types/game";
import type { PassiveTier, PassiveType, SpellType } from "@/types/game";
import type { AnySchool } from "@/config/classes";
import { RARITY_COLOR } from "./lootRarity";
import { passiveSchool } from "./passiveStatus";
import {
    comparePassivesByTier,
    passiveAugmentText,
    passiveKindLabel,
    passiveStatLines,
} from "./passiveText";

// The passive card's view of the shared passive copy (./passiveText, which the
// Scrolls-tab tooltip also reads): one object per passive. Pure and
// Phaser-free.

// Each tier's colour: the gear quality colours (fine = uncommon).
export const PASSIVE_TIER_COLOR: Record<PassiveTier, string> = {
    common: RARITY_COLOR.common,
    fine: RARITY_COLOR.uncommon,
    rare: RARITY_COLOR.rare,
    epic: RARITY_COLOR.epic,
    legendary: RARITY_COLOR.legendary,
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
    // The augment text of an epic or legendary (a stat passive's effect is its
    // stat lines, already in `statLines`).
    augment: string | null;
    // The named ability a legendary augments.
    ability: SpellType | null;
}

export const formatPassive = (id: PassiveType): PassiveText => {
    const def = PASSIVE_DEFS[id];
    return {
        name: def.name,
        tier: def.tier,
        tierLabel: passiveKindLabel(id),
        color: PASSIVE_TIER_COLOR[def.tier],
        school: passiveSchool(id),
        statLines: passiveStatLines(id),
        augment: passiveAugmentText(id)?.text ?? null,
        ability: def.tier === "legendary" ? def.ability : null,
    };
};

// Picker order: legendary → common, then by name (as the Scrolls tab).
export const passivePickerOrder = (ids: readonly PassiveType[]): PassiveType[] =>
    [...ids].sort(comparePassivesByTier);

// How many passive slots are open. All 5 for now; the level rule (one slot at
// L10/20/30/40/50) lands in F8 and replaces this.
export const unlockedPassiveSlots = (): number => ABILITY_SLOTS;
