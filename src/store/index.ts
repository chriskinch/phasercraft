import { configureStore } from "@reduxjs/toolkit";
import { gameReducer } from "./gameReducer";
import type { GameState } from "./gameReducer";
import { runtimeReducer, type RuntimeState } from "./runtimeReducer";

export interface RootState {
    game: GameState;
    runtime?: RuntimeState;
}

export default configureStore({
    reducer: {
        game: gameReducer,
        runtime: runtimeReducer,
    },
    devTools: process.env.NODE_ENV !== "production",
});
