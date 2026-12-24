import { PLAYTEST_SLOT } from "@services/saveStorage";
import { beginPlaytest, finishPlaytest } from "./runtimeReducer";
import { restoreGame, setSaveSlot } from "./gameReducer";
import type { RootState } from "./index";

// God-mode playtest sandbox (#1151). Starting one keeps the real game in
// memory and points saving at the playtest slot, so the character can be
// changed freely; ending it puts the real game back exactly as it was. Shared
// by the Progression group and the combat epic's Combat lab.

interface StoreLike {
    getState(): RootState;
    dispatch(action: { type: string }): unknown;
}

export const isPlaytesting = (state: RootState): boolean => Boolean(state.runtime?.playtest);

/** Copies the current character into the sandbox. No-op if one is running. */
export function startPlaytest(store: StoreLike): void {
    const state = store.getState();
    if (isPlaytesting(state)) return;
    store.dispatch(beginPlaytest(state.game));
    store.dispatch(setSaveSlot(PLAYTEST_SLOT));
}

/** Restores the real game held at start. No-op if none is running. */
export function endPlaytest(store: StoreLike): void {
    const real = store.getState().runtime?.playtest;
    if (!real) return;
    store.dispatch(restoreGame(real));
    store.dispatch(finishPlaytest());
}
