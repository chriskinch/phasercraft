import type { Middleware } from "@reduxjs/toolkit";
import type { RootState } from "./index";
import { recordPlaytestLevel, tickPlaytest } from "./runtimeReducer";

// Feeds the playtest pacing log (#1152): while a playtest runs, every action
// counts the play time since the last one (idle gaps capped, see pacingLog),
// and a level gained is logged at that time. Its own actions are skipped so
// it never recurses.
export const pacingMiddleware: Middleware<object, RootState> = (api) => (next) => (action) => {
    if (tickPlaytest.match(action) || recordPlaytestLevel.match(action)) return next(action);
    // Outside a playtest it only passes actions on (test stores may hold a
    // partial game slice, so nothing is read).
    if (!api.getState().runtime?.pacing) return next(action);
    const before = api.getState().game.level?.currentLevel ?? 0;
    const result = next(action);
    if (!api.getState().runtime?.pacing) return result;
    api.dispatch(tickPlaytest(Date.now()));
    const after = api.getState().game.level?.currentLevel ?? 0;
    if (after > before) api.dispatch(recordPlaytestLevel(after));
    return result;
};
