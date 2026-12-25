import { configureStore } from "@reduxjs/toolkit";
import { gameReducer } from "./gameReducer";
import type { GameState } from "./gameReducer";
import { runtimeReducer, type RuntimeState } from "./runtimeReducer";
import { newPassivesMiddleware } from "./newPassivesMiddleware";
import { pacingMiddleware } from "./pacingMiddleware";
import { firstHintsMiddleware } from "./firstHintsMiddleware";

export interface RootState {
    game: GameState;
    runtime?: RuntimeState;
}

export default configureStore({
    reducer: {
        game: gameReducer,
        runtime: runtimeReducer,
    },
    middleware: (getDefaultMiddleware) =>
        getDefaultMiddleware().concat(
            newPassivesMiddleware,
            pacingMiddleware,
            firstHintsMiddleware
        ),
    devTools: process.env.NODE_ENV !== "production",
});
