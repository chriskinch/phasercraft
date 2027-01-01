import { describe, it, expect, vi, afterEach } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { configureStore } from "@reduxjs/toolkit";
import { gameReducer } from "@store/gameReducer";
import { queueHints, runtimeReducer } from "@store/runtimeReducer";
import { TOAST_MS } from "@components/Toast";
import { HINT_COPY } from "@/lib/firstHints";
import HintToast from "./HintToast";

afterEach(() => {
    vi.useRealTimers();
});

describe("HintToast", () => {
    it("shows queued hints one at a time, in order", () => {
        vi.useFakeTimers();
        const store = configureStore({
            reducer: { game: gameReducer, runtime: runtimeReducer },
        });
        store.dispatch(queueHints(["sealed-scroll", "schematic"]));
        render(
            <Provider store={store}>
                <HintToast />
            </Provider>
        );

        expect(screen.getAllByRole("status")).toHaveLength(1);
        expect(screen.getByRole("status")).toHaveTextContent(HINT_COPY["sealed-scroll"]);
        act(() => vi.advanceTimersByTime(TOAST_MS));
        expect(screen.getByRole("status")).toHaveTextContent(HINT_COPY.schematic);
        act(() => vi.advanceTimersByTime(TOAST_MS));
        expect(screen.queryByRole("status")).toBeNull();
    });
});
