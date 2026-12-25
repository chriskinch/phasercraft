import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { configureStore, type Store } from "@reduxjs/toolkit";
import { gameReducer, toggleUi } from "@store/gameReducer";
import { runtimeReducer, setDashCooldown } from "@store/runtimeReducer";
import type { RootState } from "@store";
import { renderWithProviders } from "@ui/test-utils/renderWithProviders";
import DashButton from "./DashButton";

const makeStore = () =>
    configureStore({
        reducer: { game: gameReducer, runtime: runtimeReducer },
    }) as unknown as Store<RootState>;

describe("DashButton", () => {
    // The dash is God-mode only until its redesign lands.
    beforeEach(() => localStorage.setItem("settings", JSON.stringify({ godMode: true })));
    afterEach(() => localStorage.removeItem("settings"));

    it("tapping asks the player to dash", () => {
        const store = makeStore();
        renderWithProviders(<DashButton />, { store });
        fireEvent.click(screen.getByRole("button", { name: "Dash" }));
        expect(store.getState().runtime?.dashRequest).toBe(1);
    });

    it("shows the seconds left while cooling down", () => {
        const store = makeStore();
        store.dispatch(setDashCooldown({ readyAt: Date.now() + 2500, cooldownMs: 4000 }));
        renderWithProviders(<DashButton />, { store });
        expect(screen.getByRole("button", { name: "Dash" }).textContent).toBe("3");
    });

    it("is hidden outside God mode, until the dash redesign lands", () => {
        localStorage.removeItem("settings");
        renderWithProviders(<DashButton />, { store: makeStore() });
        expect(screen.queryByRole("button", { name: "Dash" })).toBeNull();
    });

    it("is hidden while a menu is open", () => {
        const store = makeStore();
        store.dispatch(toggleUi("settings"));
        renderWithProviders(<DashButton />, { store });
        expect(screen.queryByRole("button", { name: "Dash" })).toBeNull();
    });
});
