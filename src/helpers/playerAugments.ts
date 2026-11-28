import isEqual from "lodash/isEqual";
import store from "@store";
import mapStateToData from "@helpers/mapStateToData";
import { PASSIVE_INPUT_PATHS, resolvePassives } from "@/lib/passives";
import type { PassiveResolverInput } from "@/lib/passives";
import { schoolBonuses } from "@/lib/augments";
import type { SchoolBonuses } from "@/lib/augments";
import type { AnySchool } from "@/config/classes";
import type { AugmentId } from "@/types/augments";

// The current player's active augments (docs/specs/passives.md → Data model):
// the store side of the augment hook (src/lib/augments.ts).

export const selectAugments = (game: PassiveResolverInput): AugmentId[] =>
    resolvePassives(game).augments;

// Read live: a passive learned or swapped mid-run applies on the next read.
export const playerAugments = (): AugmentId[] => selectAugments(store.getState().game);

// The school-wide bonuses of the active epics for a spell of exactly `school`
// (shared seams, e.g. slows), read live.
export const playerSchoolBonuses = (school: AnySchool): SchoolBonuses =>
    schoolBonuses(playerAugments(), school);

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
