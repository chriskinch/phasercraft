import type { PlayerName } from "@entities/Player/AssignClass";
import { CLASS_KITS } from "@/lib/classKits";
import {
    ASCENDED_CLASS_DEFS,
    ASCENSION_LEVEL,
    ascendedClassFor,
    ascendedTitle,
    classSchools,
    getAscendedSchools,
    type AnySchool,
    type AscendedClass,
    type Ascension,
} from "@/config/classes";
import { specialById } from "@/types/game";

// Altar of Ascension (docs/specs/ascension.md, step 6): pure gating and the
// path picker's preview, shared by TownScene and the React picker.

/**
 * - `locked`: below ASCENSION_LEVEL; the altar only shows a hint.
 * - `open`: level ≥ ASCENSION_LEVEL and not ascended; the path picker opens.
 * - `ascended`: already ascended; the picker opens in respec mode (step 7b).
 */
export type AltarState = "locked" | "open" | "ascended";

export const altarState = (level: number, ascension: Ascension | null): AltarState => {
    if (ascension) return "ascended";
    return level >= ASCENSION_LEVEL ? "open" : "locked";
};

/** The label floating over the altar for each state. */
export const altarHint = (state: AltarState): string => {
    switch (state) {
        case "locked":
            return `Reach level ${ASCENSION_LEVEL}`;
        case "open":
            return "Altar of Ascension";
        case "ascended":
            return "";
    }
};

export interface AscensionPreview {
    second: PlayerName;
    ascended: AscendedClass;
    // Display name, e.g. "Death Knight".
    title: string;
    // Portrait / sprite sheet key (public/UI/player/<texture>.gif).
    texture: string;
    // Every school the ascended class has.
    schools: readonly AnySchool[];
    // The schools the pick adds on top of the base class's own.
    gained: readonly AnySchool[];
}

/** What picking `second` at the altar turns a `base` character into. */
export const ascensionPreview = (base: PlayerName, second: PlayerName): AscensionPreview => {
    const ascended = ascendedClassFor(base, second);
    const schools = getAscendedSchools(ascended);
    const own = classSchools(base) as readonly AnySchool[];
    return {
        second,
        ascended,
        title: ascendedTitle(ascended),
        texture: ASCENDED_CLASS_DEFS[ascended].texture,
        schools,
        gained: schools.filter((school) => !own.includes(school)),
    };
};

/** The five base classes a second class can be, in picker order. */
export const ASCENSION_PATHS = Object.keys(CLASS_KITS) as PlayerName[];

/** One preview per path, the base class's own included. */
export const ascensionPreviews = (base: PlayerName): AscensionPreview[] =>
    ASCENSION_PATHS.map((second) => ascensionPreview(base, second));

// Respec (docs/specs/ascension.md, step 7b; maintainer change 2026-10-15): paid
// at the altar and applied instantly — no trial.
export const RESPEC_COST = { coins: 1000, special: "soul-prism", specials: 1 } as const;

export interface RespecFunds {
    coins: number;
    specials: Record<string, number>;
}

/** What the player is short of for a respec, e.g. ["200 more coins"]; empty when affordable. */
export const respecShortfall = ({ coins, specials }: RespecFunds): string[] => {
    const short: string[] = [];
    if (coins < RESPEC_COST.coins) short.push(`${RESPEC_COST.coins - coins} more coins`);
    const prisms = specials[RESPEC_COST.special] ?? 0;
    if (prisms < RESPEC_COST.specials) {
        const name = specialById(RESPEC_COST.special)?.name ?? RESPEC_COST.special;
        short.push(`${RESPEC_COST.specials - prisms} more ${name}`);
    }
    return short;
};
