import type { Middleware, UnknownAction } from "@reduxjs/toolkit";
import { isMonsterPart } from "@/types/game";
import { passiveHintKinds, type HintKind } from "@/lib/firstHints";
import {
    addComponent,
    addPassiveScroll,
    addScroll,
    addSchematic,
    addSealedScroll,
    addSpecial,
    craftSpell,
    markHintsSeen,
    unseal,
} from "./gameReducer";
import type { GameState } from "./gameReducer";
import { queueHints } from "./runtimeReducer";

// First-time hints (#1163). These add actions come from picking a drop up in
// the field (src/entities/Loot) and from quest board rewards, both first
// sights worth a hint; starter kits, God-mode presets and shop purchases use
// others. Base materials (scrap, bone...) share addComponent but get no hint. Spell scrolls no longer drop in the field:
// they come from the Arcanum (Unseal, Craft), so those count too, but only
// when a scroll was actually gained.
const hintKindsOf = (action: UnknownAction): HintKind[] => {
    if (addSealedScroll.match(action)) return ["sealed-scroll"];
    if (addSchematic.match(action)) return ["schematic"];
    if (addSpecial.match(action)) return ["special"];
    if (addComponent.match(action))
        return isMonsterPart(action.payload.type) ? ["monster-part"] : [];
    if (addPassiveScroll.match(action)) return passiveHintKinds(action.payload.id);
    return [];
};

const scrollCount = (game: GameState): number =>
    Object.values(game.scrolls ?? {}).reduce(
        (total, levels) =>
            total + Object.values(levels ?? {}).reduce((sum, n) => sum + (n ?? 0), 0),
        0
    );

/** Queues the hint for each first pickup and marks it seen for the character. */
export const firstHintsMiddleware: Middleware<object, { game: GameState }> =
    (api) => (next) => (action) => {
        const scrollAction =
            addScroll.match(action) || unseal.match(action) || craftSpell.match(action);
        const scrollsBefore = scrollAction ? scrollCount(api.getState().game) : 0;
        const result = next(action);
        const kinds = hintKindsOf(action as UnknownAction);
        if (scrollAction && scrollCount(api.getState().game) > scrollsBefore) {
            kinds.push("spell-scroll");
        }
        if (kinds.length === 0) return result;
        const seen = api.getState().game.hintsSeen ?? [];
        const fresh = kinds.filter((kind) => !seen.includes(kind));
        if (fresh.length) {
            api.dispatch(markHintsSeen(fresh));
            api.dispatch(queueHints(fresh));
        }
        return result;
    };
