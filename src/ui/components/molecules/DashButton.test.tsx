import { describe, it, expect } from "vitest";
import { act, fireEvent, screen } from "@testing-library/react";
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

    it("shows for every player, God mode or not (#1207)", () => {
        localStorage.removeItem("settings");
        renderWithProviders(<DashButton />, { store: makeStore() });
        expect(screen.getByRole("button", { name: "Dash" })).toBeTruthy();
    });

    it("shows no number once ready, and the shade covers the share still cooling", () => {
        const store = makeStore();
        renderWithProviders(<DashButton />, { store });
        const button = screen.getByRole("button", { name: "Dash" });
        expect(button.textContent).toBe("");
        expect(button.dataset.ready).toBe("true");
        act(() => {
            store.dispatch(setDashCooldown({ readyAt: Date.now() + 3000, cooldownMs: 4000 }));
        });
        expect(button.dataset.ready).toBe("false");
        const share = Number(button.style.getPropertyValue("--cooldown"));
        expect(share).toBeCloseTo(0.75, 1);
    });

    it("is hidden while a menu is open", () => {
        const store = makeStore();
        store.dispatch(toggleUi("settings"));
        renderWithProviders(<DashButton />, { store });
        expect(screen.queryByRole("button", { name: "Dash" })).toBeNull();
    });
});
