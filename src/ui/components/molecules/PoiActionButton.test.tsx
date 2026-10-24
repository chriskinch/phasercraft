import { describe, it, expect, vi } from "vitest";
import { act, fireEvent, screen } from "@testing-library/react";
import { configureStore, type Store } from "@reduxjs/toolkit";
import { gameReducer, toggleUi } from "@store/gameReducer";
import { runtimeReducer, setPoiPrompt, type PoiPrompt } from "@store/runtimeReducer";
import type { RootState } from "@store";
import { renderWithProviders } from "@ui/test-utils/renderWithProviders";
import PoiActionButton from "./PoiActionButton";

const makeStore = () =>
    configureStore({
        reducer: { game: gameReducer, runtime: runtimeReducer },
    }) as unknown as Store<RootState>;

const renderWith = (prompt: PoiPrompt | null) => {
    const store = makeStore();
    store.dispatch(setPoiPrompt(prompt));
    return renderWithProviders(<PoiActionButton />, { store });
};

describe("PoiActionButton", () => {
    it("renders nothing while the player is on no usable POI", () => {
        renderWith(null);
        expect(screen.queryByRole("button")).toBeNull();
    });

    it.each([
        ["armory", "Enter"],
        ["entrance", "Travel"],
    ] as const)("labels %s's button %s, placed at the published point", (poi, label) => {
        renderWith({ poi, label, x: 120, y: 80 });

        expect(screen.getByRole("button", { name: label })).toBeTruthy();
        const anchor = screen.getByTestId("poi-action");
        expect(anchor.style.left).toBe("120px");
        expect(anchor.style.top).toBe("80px");
    });

    it("tapping asks the scene to interact with that POI", () => {
        const { store } = renderWith({ poi: "armory", label: "Enter", x: 0, y: 0 });

        fireEvent.click(screen.getByRole("button", { name: "Enter" }));

        expect(store.getState().runtime?.poiRequest).toBe("armory");
    });

    it("keeps presses from reaching the game canvas", () => {
        renderWith({ poi: "armory", label: "Enter", x: 0, y: 0 });
        const onWindow = vi.fn();
        window.addEventListener("pointerdown", onWindow);
        window.addEventListener("mousedown", onWindow);
        window.addEventListener("touchstart", onWindow);

        try {
            const button = screen.getByRole("button", { name: "Enter" });
            fireEvent.pointerDown(button);
            fireEvent.mouseDown(button);
            fireEvent.touchStart(button);

            expect(onWindow).not.toHaveBeenCalled();
        } finally {
            window.removeEventListener("pointerdown", onWindow);
            window.removeEventListener("mousedown", onWindow);
            window.removeEventListener("touchstart", onWindow);
        }
    });

    it("hides at once while a menu is open and returns when it closes", () => {
        const { store } = renderWith({ poi: "armory", label: "Enter", x: 0, y: 0 });

        act(() => void store.dispatch(toggleUi("armory")));
        expect(screen.queryByRole("button")).toBeNull();

        act(() => void store.dispatch(toggleUi("armory")));
        expect(screen.getByRole("button", { name: "Enter" })).toBeTruthy();
    });
});
