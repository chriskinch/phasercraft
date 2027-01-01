import { INITIAL_RECIPES, PASSIVE_DEFS, isMonsterPart } from "@/types/game";
import type { PassiveType } from "@/types/game";
import type { GameState } from "@store/game/state";

// First-time hints (#1163, goals spec → Signposting): the first time a
// character picks up something a town building (or the bag) handles, a
// one-line toast names where to take it. Each shows once per character.

export const HINT_KINDS = [
    "sealed-scroll",
    "schematic",
    "special",
    "monster-part",
    "epic-passive-scroll",
    "passive-scroll",
    "spell-scroll",
] as const;
export type HintKind = (typeof HINT_KINDS)[number];

export const HINT_COPY: Record<HintKind, string> = {
    "sealed-scroll": "Sealed scroll! Unseal it at the Arcanum in town.",
    schematic: "Schematic! Learn it at the Blacksmith in town.",
    special: "Special item! Slot it into a craft at the Blacksmith.",
    "monster-part": "Monster part! Craft gear with it at the Blacksmith.",
    "epic-passive-scroll": "Epic passive! Attune it to a legendary at the Arcanum.",
    "passive-scroll": "Passive scroll! Read it from your bag.",
    "spell-scroll": "Spell scroll! Read it from your bag.",
};

const isEpicOrBetter = (id: PassiveType): boolean => {
    const tier = PASSIVE_DEFS[id]?.tier;
    return tier === "epic" || tier === "legendary";
};

/** The hint kinds a picked-up passive scroll counts for, epic first. */
export const passiveHintKinds = (id: PassiveType): HintKind[] =>
    PASSIVE_DEFS[id]?.tier === "epic"
        ? ["epic-passive-scroll", "passive-scroll"]
        : ["passive-scroll"];

const nonEmpty = (record: object | undefined): boolean =>
    !!record && Object.keys(record).length > 0;

/**
 * A save from before hints existed counts everything it already has, or has
 * clearly had, as seen, so an established character isn't told about systems
 * it already uses.
 */
export function seenFromHoldings(game: GameState): HintKind[] {
    const passives = [
        ...(Object.keys(game.passiveScrolls ?? {}) as PassiveType[]),
        ...(game.learnedPassives ?? []),
    ];
    const had: Record<HintKind, boolean> = {
        "sealed-scroll": nonEmpty(game.sealedScrolls) || nonEmpty(game.sealOffers),
        schematic:
            nonEmpty(game.schematics) ||
            (game.recipes ?? []).some((id) => !INITIAL_RECIPES.includes(id)),
        special: nonEmpty(game.specials),
        "monster-part": (game.components ?? []).some(
            (stack) => stack.quantity > 0 && isMonsterPart(stack.type)
        ),
        "epic-passive-scroll": passives.some(isEpicOrBetter),
        "passive-scroll": passives.length > 0,
        "spell-scroll": nonEmpty(game.scrolls) || (game.spellRecipes ?? []).length > 0,
    };
    return HINT_KINDS.filter((kind) => had[kind]);
}

/** Keeps only known kinds, once each; anything else in a save is dropped. */
export const migrateHintsSeen = (value: unknown): HintKind[] | null =>
    Array.isArray(value) ? HINT_KINDS.filter((kind) => (value as unknown[]).includes(kind)) : null;
