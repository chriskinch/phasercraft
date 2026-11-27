import {
    COMPONENT_DEFS,
    PASSIVE_DEFS,
    PASSIVE_DISPEL_RETURN,
    PASSIVE_TIERS,
    SPELL_DEFS,
    specialById,
} from "@/types/game";
import type { ComponentType, PassiveStat, PassiveTier, PassiveType } from "@/types/game";

// Shared copy for a passive (docs/specs/passives.md → Screens): the Scrolls-tab
// tooltip, the passive card and the Arcanum read the same lines from here.

// Player-facing name of each passive stat (sentence case after the number).
export const PASSIVE_STAT_LABELS: Record<PassiveStat, string> = {
    attack_power: "Attack power",
    attack_speed: "Attack speed",
    magic_power: "Magic power",
    critical_chance: "Crit chance",
    speed: "Speed",
    defence: "Defence",
    health_max: "Max health",
    health_regen_rate: "Health regen rate",
    health_regen_value: "Health regen",
    effect_duration: "Effect duration",
    healing_done: "Healing done",
    shield_strength: "Shield strength",
    resource_regen: "Resource regen",
    resource_max: "Max resource",
    cost_reduction: "Resource cost",
    cooldown_reduction: "Cooldown reduction",
    crit_damage: "Crit damage",
    lifesteal: "Lifesteal",
    damage_reduction: "Damage reduction",
    thorns: "Thorns",
    cc_reduction: "CC reduction",
};

// One stat as a line: whole percent, except crit chance (points); cost
// reduction reads as a cheaper cost ("−5% Resource cost").
export const passiveStatLine = (stat: PassiveStat, value: number): string => {
    const unit = stat === "critical_chance" ? "" : "%";
    const sign = stat === "cost_reduction" ? "−" : "+";
    return `${sign}${value}${unit} ${PASSIVE_STAT_LABELS[stat]}`;
};

// The passive-only stats whose total reads as a gain ("+15%"); the rest read
// as a plain amount ("6%"), as on the F9 Character-screen mockup.
const SIGNED_TOTALS: ReadonlySet<PassiveStat> = new Set([
    "crit_damage",
    "effect_duration",
    "healing_done",
    "shield_strength",
    "resource_regen",
    "resource_max",
]);

// A Character-screen "From passives" row, worded like the stat rows above it
// ("cooldown reduction: 6%"); the label is capitalised by the row's CSS.
export const passiveTotalLabel = (stat: PassiveStat): string =>
    stat === "cc_reduction" ? "CC reduction" : stat.split("_").join(" ");

export const passiveTotalValue = (stat: PassiveStat, value: number): string => {
    const rounded = Math.round(value * 100) / 100;
    const sign = rounded > 0 && SIGNED_TOTALS.has(stat) ? "+" : "";
    return `${sign}${rounded}%`;
};

// The passive's stat lines, in catalogue order.
export const passiveStatLines = (id: PassiveType): string[] =>
    (Object.entries(PASSIVE_DEFS[id].stats) as [PassiveStat, number | undefined][]).flatMap(
        ([stat, value]) => (typeof value === "number" ? [passiveStatLine(stat, value)] : [])
    );

export const passiveTierLabel = (tier: PassiveTier): string =>
    tier.charAt(0).toUpperCase() + tier.slice(1);

// "Epic passive" (the school, when there is one, follows as a badge).
export const passiveKindLabel = (id: PassiveType): string =>
    `${passiveTierLabel(PASSIVE_DEFS[id].tier)} passive`;

export interface PassiveAugmentText {
    // The named ability a legendary augments; null for an epic.
    ability: string | null;
    text: string;
}

// The augment an epic or legendary carries; null for a stat passive, whose
// effect is its stat lines.
export const passiveAugmentText = (id: PassiveType): PassiveAugmentText | null => {
    const def = PASSIVE_DEFS[id];
    if (def.tier === "epic") return { ability: null, text: def.effect };
    if (def.tier === "legendary")
        return { ability: SPELL_DEFS[def.ability].name, text: def.effect };
    return null;
};

// Scrolls-tab order for passive scrolls: legendary first, down to common, then
// by name (maintainer decision on the F3 design review).
export const comparePassivesByTier = (a: PassiveType, b: PassiveType): number => {
    const ta = PASSIVE_TIERS.indexOf(PASSIVE_DEFS[a].tier);
    const tb = PASSIVE_TIERS.indexOf(PASSIVE_DEFS[b].tier);
    return tb - ta || PASSIVE_DEFS[a].name.localeCompare(PASSIVE_DEFS[b].name);
};

// What dispelling one scroll of the passive returns, from its tier's
// PASSIVE_DISPEL_RETURN: "4 Ichor, 1 random special". Given the specials
// actually rolled (`dispelPassiveScroll`'s payload), names them instead:
// "4 Ichor, 1 Ember Core".
export const passiveDispelYieldText = (id: PassiveType, rolled?: readonly string[]): string => {
    const { materials, specials } = PASSIVE_DISPEL_RETURN[PASSIVE_DEFS[id].tier];
    const counts = new Map<string, number>();
    for (const sid of rolled ?? []) counts.set(sid, (counts.get(sid) ?? 0) + 1);
    const specialParts = rolled
        ? [...counts].map(([sid, count]) => `${count} ${specialById(sid)?.name ?? sid}`)
        : specials > 0
          ? [`${specials} random special${specials === 1 ? "" : "s"}`]
          : [];
    return [
        ...(Object.entries(materials) as [ComponentType, number][]).map(
            ([type, count]) => `${count} ${COMPONENT_DEFS[type].name}`
        ),
        ...specialParts,
    ].join(", ");
};

// The Arcanum Merge tab's tooltip hint for a passive scroll: passives have no
// levels, so they never merge; dispelling is their Arcanum action.
export const passiveArcanumHint = (id: PassiveType): string => {
    const { specials } = PASSIVE_DISPEL_RETURN[PASSIVE_DEFS[id].tier];
    const extra =
        specials === 0 ? "" : specials === 1 ? " and a special" : ` and ${specials} specials`;
    return `Passives don't merge. Dispel it for parts${extra}.`;
};
