import type { Middleware } from "@reduxjs/toolkit";
import { loadGame } from "./gameReducer";
import type { GameState } from "./gameReducer";
import { clearNewPassives, markPassivesNew } from "./runtimeReducer";

// Feeds the passive picker's "New" pill: any action that grows
// `learnedPassives` (reading a passive scroll, mid-run included) marks the
// added passives new. Loading a save is not learning: it clears the list.
export const newPassivesMiddleware: Middleware<object, { game: GameState }> =
    (api) => (next) => (action) => {
        const before = api.getState().game.learnedPassives;
        const result = next(action);
        if (loadGame.match(action)) {
            api.dispatch(clearNewPassives());
            return result;
        }
        const after = api.getState().game.learnedPassives;
        if (after !== before) {
            const added = after.filter((id) => !before.includes(id));
            if (added.length) api.dispatch(markPassivesNew(added));
        }
        return result;
    };
