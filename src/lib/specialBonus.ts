import { appliedStatValue, conversionFor, formatStatValue } from "@/lib/statConversion";
import type { SlottableSpecial, SpecialItem } from "@/types/game";

export interface SpecialBonusRow {
    name: string;
    label: string;
    display: string;
}

/**
 * A special item's bonus as a stat row (label + signed display value),
 * formatted like any gear stat. Shared by the Blacksmith and the inventory.
 * `null` for a special with no bonus (the Soul Prism).
 */
export function specialBonusRow(special: SlottableSpecial): SpecialBonusRow;
export function specialBonusRow(special: SpecialItem): SpecialBonusRow | null;
export function specialBonusRow(special: SpecialItem): SpecialBonusRow | null {
    if (!special.bonus) return null;
    const { name, value } = special.bonus;
    return {
        name,
        label: conversionFor(name).label,
        display: formatStatValue(name, appliedStatValue(name, value), { signed: true }),
    };
}
