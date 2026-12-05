import { ABILITY_SLOTS, PASSIVE_DEFS, SPELL_DEFS, isPassiveType } from "@/types/game";
import type { PassiveType, SpellType } from "@/types/game";
import type { PlayerName } from "@entities/Player/AssignClass";
import { schoolLabel, type AnySchool, type Ascension } from "@/config/classes";
import { hasSchool } from "./classKits";
import { comparePassivesByTier } from "./passiveText";

// Phaser-free rules for passive scrolls and passive slots (docs/specs/passives.md
// → Decisions, Screens). Mirrors the `readPassiveScroll` reducer's guards so a
// Learn button is only enabled when the read would succeed.

// Player level at which each passive slot opens, slot 1 → 5 (docs/specs/passives.md
// → Decisions: Slot unlocks). No slots below the first. Placeholder numbers.
export const PASSIVE_SLOT_LEVELS: readonly number[] = [10, 20, 30, 40, 50];

// How many passive slots are open at `level`. Derived, never saved. A missing or
// non-numeric level opens none.
export const unlockedPassiveSlots = (level: number): number =>
    PASSIVE_SLOT_LEVELS.filter((unlock) => level >= unlock).length;

// The player level that unlocks passive slot `slot` (0-based).
export const passiveSlotLevel = (slot: number): number =>
    PASSIVE_SLOT_LEVELS[slot] ?? PASSIVE_SLOT_LEVELS[PASSIVE_SLOT_LEVELS.length - 1]!;

// The first empty passive slot that is unlocked at `level`, or -1 when none is.
// Slots open left to right, so the first empty slot is the only candidate.
export const firstOpenPassiveSlot = (
    passiveLoadout: readonly (PassiveType | null)[],
    level: number
): number => {
    const slot = passiveLoadout.indexOf(null);
    return slot !== -1 && slot < unlockedPassiveSlots(level) ? slot : -1;
};

// Fit a loadout to the slots open at `level`. Unchanged when every slotted
// passive already sits in an unlocked slot; otherwise the slotted passives
// move, in slot order, into the lowest unlocked slots and any that don't fit
// are unslotted (still learned). For saves written while all 5 slots were open,
// and for god mode lowering the level.
export const fitPassiveLoadout = (
    passiveLoadout: readonly (PassiveType | null)[],
    level: number
): (PassiveType | null)[] => {
    const open = unlockedPassiveSlots(level);
    if (passiveLoadout.every((id, i) => id === null || i < open)) return [...passiveLoadout];
    const slotted = passiveLoadout.filter((id): id is PassiveType => id !== null).slice(0, open);
    return Array.from({ length: ABILITY_SLOTS }, (_, i) => slotted[i] ?? null);
};

interface SchoolContext {
    character: PlayerName | null;
    ascension: Ascension | null;
}

// The school a passive is gated on: an epic's own school, a legendary's named
// ability's school, none for stat passives (universal).
export const passiveSchool = (id: PassiveType): AnySchool | null => {
    const def = PASSIVE_DEFS[id];
    if (def.tier === "epic") return def.school;
    if (def.tier === "legendary") return SPELL_DEFS[def.ability].school;
    return null;
};

// Whether the character has the school a passive needs (always true for stat
// passives).
export const hasPassiveSchool = ({ character, ascension }: SchoolContext, id: PassiveType) => {
    const school = passiveSchool(id);
    return school === null || hasSchool(character, ascension, school);
};

export type PassiveScrollState = "learn" | "learned" | "offSchool";

export interface PassiveScrollStatus {
    state: PassiveScrollState;
    readable: boolean;
    // Hint line under the scroll's tooltip (purple when readable, red when not).
    hint: string;
}

interface PassiveContext extends SchoolContext {
    learnedPassives: readonly PassiveType[];
    passiveLoadout: readonly (PassiveType | null)[];
    // Player level: only unlocked slots count as free.
    level: number;
}

// The spec's Scrolls-tab state table. A learned passive can never be read
// again, so "learned" wins over "offSchool" (e.g. an epic kept through a respec).
export const passiveScrollStatus = (ctx: PassiveContext, id: PassiveType): PassiveScrollStatus => {
    if (ctx.learnedPassives.includes(id)) {
        return {
            state: "learned",
            readable: false,
            hint: "Already known — sell or dispel at the Arcanum.",
        };
    }
    const school = passiveSchool(id);
    if (!hasPassiveSchool(ctx, id)) {
        return {
            state: "offSchool",
            readable: false,
            hint: `${schoolLabel(school ?? "")} school only. Sell it or dispel it.`,
        };
    }
    const name = PASSIVE_DEFS[id].name;
    return {
        state: "learn",
        readable: true,
        hint:
            firstOpenPassiveSlot(ctx.passiveLoadout, ctx.level) !== -1
                ? `Learns ${name} and fills an empty passive slot.`
                : `Learns ${name}. Open Abilities to equip it.`,
    };
};

interface InactiveContext extends SchoolContext {
    abilityLoadout: readonly (SpellType | null)[];
}

// Why a slotted passive has no effect, or null when it is active. Derived, never
// saved: an epic or legendary whose school the character lacks (e.g. after a
// respec), or a legendary whose ability isn't in the active loadout.
export const passiveInactiveReason = (id: PassiveType, ctx: InactiveContext): string | null => {
    const def = PASSIVE_DEFS[id];
    const school = passiveSchool(id);
    if (school !== null && !hasPassiveSchool(ctx, id)) {
        return `Needs the ${schoolLabel(school)} school`;
    }
    if (def.tier === "legendary" && !ctx.abilityLoadout.includes(def.ability)) {
        return `Requires ${SPELL_DEFS[def.ability].name} equipped`;
    }
    return null;
};

export const isPassiveInactive = (id: PassiveType, ctx: InactiveContext): boolean =>
    passiveInactiveReason(id, ctx) !== null;

export interface PassivePickerFilters {
    // Show passives of schools the character doesn't have.
    allSchools: boolean;
    // Show legendaries whose ability isn't equipped (learned or not).
    needsAbility: boolean;
}

interface PickerContext extends InactiveContext {
    passiveLoadout: readonly (PassiveType | null)[];
}

// Whether the passive picker lists `id` under `filters`. Equipped passives are
// always listed, so their slot badges stay visible. An off-school passive
// follows `allSchools` only (its ability can't be equipped either).
export const passiveShownInPicker = (
    id: PassiveType,
    ctx: PickerContext,
    filters: PassivePickerFilters
): boolean => {
    if (ctx.passiveLoadout.includes(id)) return true;
    if (!hasPassiveSchool(ctx, id)) return filters.allSchools;
    const def = PASSIVE_DEFS[id];
    if (def.tier === "legendary" && !ctx.abilityLoadout.includes(def.ability)) {
        return filters.needsAbility;
    }
    return true;
};

export interface PassiveScrollStackView {
    // `passive_<PassiveType>`, unique per tile (never a spell scroll's key).
    key: string;
    passive: PassiveType;
    count: number;
}

export const passiveScrollKey = (id: PassiveType): string => `passive_${id}`;

// One Scrolls-tab tile per passive held, legendary first down to common, then by
// name (maintainer decision on the F3 design review).
export const passiveScrollStacks = (
    passiveScrolls: Partial<Record<PassiveType, number>>
): PassiveScrollStackView[] =>
    (Object.keys(passiveScrolls) as PassiveType[])
        .filter((id) => isPassiveType(id) && (passiveScrolls[id] ?? 0) > 0)
        .sort(comparePassivesByTier)
        .map((id) => ({ key: passiveScrollKey(id), passive: id, count: passiveScrolls[id]! }));

// Toast after a successful passive Learn, worked out from the loadout *before*
// the read (the reducer slots a newly learned passive in the first empty
// unlocked slot; with none free it only learns).
export const passiveLearnToast = (
    passiveLoadout: readonly (PassiveType | null)[],
    level: number,
    id: PassiveType
): string => {
    const name = PASSIVE_DEFS[id].name;
    const slot = firstOpenPassiveSlot(passiveLoadout, level);
    return slot === -1
        ? `Learned ${name} — open Abilities to equip`
        : `Learned ${name} — equipped in passive slot ${slot + 1}`;
};
