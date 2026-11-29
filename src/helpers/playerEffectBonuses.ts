import isEqual from "lodash/isEqual";
import store from "@store";
import mapStateToData from "@helpers/mapStateToData";
import { resolveEffectBonuses } from "@/lib/effectBonuses";
import type { EffectBonuses } from "@/lib/effectBonuses";
import { scaledDuration } from "@/lib/levelScaling";
import { boonDurationPct, rootDurationPct } from "@/lib/spellValues";
import { playerSchoolBonuses } from "@helpers/playerAugments";
import { SPELL_DEFS } from "@/types/game";
import { PASSIVE_INPUT_PATHS } from "@/lib/passives";
import type { PassiveResolverInput } from "@/lib/passives";
import type { SpellLevel, SpellType } from "@/types/game";

// The store side of the duration + effect-strength seam (src/lib/effectBonuses.ts):
// the current player's active passives, read live so a passive learned or
// swapped mid-run applies on the next cast.

export const playerEffectBonuses = (): EffectBonuses =>
    resolveEffectBonuses(store.getState().game as PassiveResolverInput | undefined);

// The duration a player's spell applies (its level curve plus the
// effect-duration bonus); pass `tick` for a ticking effect (whole ticks).
export const playerEffectDuration = (
    spell: SpellType | undefined,
    base: number,
    level: SpellLevel,
    tick?: number,
    aspect?: string
): number => scaledDuration(spell, base, level, playerEffectBonuses().durationPct, tick, aspect);

// The duration of a boon a player's spell applies: as playerEffectDuration,
// plus its school's boon-duration bonus (Inner Blaze), added to the
// effect-duration bonus (one extension, whole ticks with `tick`). The boon
// seam: every boon spell reads its duration here, tagged `durationBoon`.
export const playerBoonDuration = (
    spell: SpellType | undefined,
    base: number,
    level: SpellLevel,
    tick?: number
): number => {
    const school = spell ? playerSchoolBonuses(SPELL_DEFS[spell].school) : {};
    const pct = boonDurationPct({ ...playerEffectBonuses(), ...school });
    return scaledDuration(spell, base, level, pct, tick);
};

// The duration of a root a player's spell applies: as playerEffectDuration,
// plus its school's root-duration bonus (Rootbound), added to the
// effect-duration bonus (one extension). The root seam: every root spell
// tagged `durationCC: "root"` reads its duration here; boss resistance still
// shortens it on apply (the cc-tagged `root` effect).
export const playerRootDuration = (
    spell: SpellType | undefined,
    base: number,
    level: SpellLevel
): number => {
    const school = spell ? playerSchoolBonuses(SPELL_DEFS[spell].school) : {};
    const pct = rootDurationPct({ ...playerEffectBonuses(), ...school });
    return scaledDuration(spell, base, level, pct);
};

/**
 * Calls `fn` with the active effect bonuses whenever they change: a passive
 * learned or swapped, or a loadout / ascension change that (in)activates one.
 * Same store-subscription path as watchAugments. Returns the release; call it
 * from the owner's cleanup().
 */
export function watchEffectBonuses(fn: (bonuses: EffectBonuses) => void): () => void {
    let last = playerEffectBonuses();
    const onChange = () => {
        const next = playerEffectBonuses();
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
