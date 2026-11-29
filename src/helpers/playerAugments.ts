import isEqual from "lodash/isEqual";
import store from "@store";
import mapStateToData from "@helpers/mapStateToData";
import { PASSIVE_INPUT_PATHS, resolvePassives } from "@/lib/passives";
import type { PassiveResolverInput } from "@/lib/passives";
import {
    NO_SCHOOL_BONUSES,
    crimsonEngineMultiplier,
    schoolBonuses,
    schoolDamageMultiplier,
} from "@/lib/augments";
import type { SchoolBonuses } from "@/lib/augments";
import type { AnySchool } from "@/config/classes";
import { SPELL_DEFS } from "@/types/game";
import type { SpellType } from "@/types/game";
import type { AugmentId } from "@/types/augments";
import type { DamageSource } from "@entities/Enemy/events";

// The current player's active augments (docs/specs/passives.md → Data model):
// the store side of the augment hook (src/lib/augments.ts).

export const selectAugments = (game: PassiveResolverInput): AugmentId[] =>
    resolvePassives(game).augments;

// Read live: a passive learned or swapped mid-run applies on the next read.
export const playerAugments = (): AugmentId[] => selectAugments(store.getState().game);

// The school-wide bonuses of the active epics for a spell of exactly `school`
// (shared seams, e.g. slows, boon duration), read live; none for a state without a
// passive loadout (a partial test or pre-load state).
export const playerSchoolBonuses = (school: AnySchool): Readonly<SchoolBonuses> => {
    const game = store.getState().game as PassiveResolverInput | undefined;
    if (!game?.passiveLoadout || !game.learnedPassives) return NO_SCHOOL_BONUSES;
    return schoolBonuses(selectAugments(game), school);
};

// Whether the player's Blood Furnace is burning (set by the spell on start/end).
let bloodFurnaceActive = false;
export const setBloodFurnaceActive = (active: boolean): void => {
    bloodFurnaceActive = active;
};

// The school damage multiplier on a player hit from `source` (Inner Blaze):
// a spell hit takes its spell's exact school's damage bonus; anything else
// (weapon, DoT tick, minion, thorns) is ×1. Read live, on every spell hit.
export const playerSourceDamageMultiplier = (source: DamageSource): number => {
    if (source.kind !== "spell" || !source.id) return 1;
    const def = SPELL_DEFS[source.id as SpellType] as (typeof SPELL_DEFS)[SpellType] | undefined;
    if (!def) return 1;
    // Crimson Engine: any player spell hit (not weapon, DoT, minion, thorns)
    // while Blood Furnace burns; read live, stacks multiplicatively with the school bonus.
    const crimson = crimsonEngineMultiplier(playerAugments(), bloodFurnaceActive);
    return schoolDamageMultiplier(playerSchoolBonuses(def.school)) * crimson;
};

// The school lifesteal (whole percent) on a player hit from `source` (Hunger):
// a spell hit takes its spell's exact school's lifesteal bonus; anything else
// (weapon, DoT tick, minion, thorns) takes none. Read live, on every hit.
export const playerSourceLifesteal = (source: DamageSource): number => {
    if (source.kind !== "spell" || !source.id) return 0;
    const def = SPELL_DEFS[source.id as SpellType] as (typeof SPELL_DEFS)[SpellType] | undefined;
    return def ? playerSchoolBonuses(def.school).lifestealPct : 0;
};

/**
 * Calls `fn` with the active augments whenever they change: a passive learned
 * or swapped, or a loadout / ascension change that (in)activates one. Same
 * store-subscription path as Boons' live stat recompute. Returns the release;
 * call it from the owner's cleanup().
 */
export function watchAugments(
    fn: (augments: AugmentId[]) => void,
    { init = false }: { init?: boolean } = {}
): () => void {
    let last = playerAugments();
    if (init) fn(last);
    const onChange = () => {
        const next = playerAugments();
        if (isEqual(next, last)) return;
        last = next;
        fn(next);
    };
    const unsubscribes = PASSIVE_INPUT_PATHS.map((path) =>
        mapStateToData(path, onChange, { init: false })
    );
    return () => {
        for (const unsubscribe of unsubscribes.splice(0)) unsubscribe();
    };
}

/**
 * Calls `fn` whenever the school-wide bonuses for `school` change (an epic of
 * that school learned, swapped or (in)activated). Returns the release; call it
 * from the owner's cleanup().
 */
export function watchSchoolBonuses(school: AnySchool, fn: () => void): () => void {
    let last = playerSchoolBonuses(school);
    const onChange = () => {
        const next = playerSchoolBonuses(school);
        if (isEqual(next, last)) return;
        last = next;
        fn();
    };
    const unsubscribes = PASSIVE_INPUT_PATHS.map((path) =>
        mapStateToData(path, onChange, { init: false })
    );
    return () => {
        for (const unsubscribe of unsubscribes.splice(0)) unsubscribe();
    };
}
