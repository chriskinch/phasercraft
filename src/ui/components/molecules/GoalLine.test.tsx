import { configureStore } from "@reduxjs/toolkit";
import { act, fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import GoalLine from "@components/GoalLine";
import { gameReducer, loadGame } from "@store/gameReducer";
import { setQuest } from "@store/game/quests";
import { runtimeReducer } from "@store/runtimeReducer";
import { renderWithProviders } from "@ui/test-utils/renderWithProviders";

const renderLine = () => {
    const store = configureStore({ reducer: { game: gameReducer, runtime: runtimeReducer } });
    renderWithProviders(<GoalLine />, { store });
    return store;
};
const line = () => screen.getByTestId("goal-line");

describe("GoalLine", () => {
    it("starts open and a tap minimises it, then opens it", () => {
        renderLine();
        expect(line()).toHaveTextContent("Kill 10 enemies in the Forest (0/10)");
        expect(line()).toHaveAttribute("aria-expanded", "true");
        fireEvent.click(line());
        expect(line()).toHaveTextContent(/^!$/);
        expect(line()).toHaveAccessibleName("Show goal");
        fireEvent.click(line());
        expect(line()).toHaveTextContent("Kill 10 enemies");
    });

    it("marks a different goal while minimised until opened", () => {
        const store = renderLine();
        fireEvent.click(line());
        act(() => void store.dispatch(setQuest(1, "done")));
        expect(line()).toHaveAccessibleName("Show new goal");
        fireEvent.click(line());
        fireEvent.click(line());
        expect(line()).toHaveAccessibleName("Show goal");
    });

    it("opens again when a save loads", () => {
        const store = renderLine();
        fireEvent.click(line());
        act(() => void store.dispatch(loadGame(store.getState().game)));
        expect(line()).toHaveAttribute("aria-expanded", "true");
    });

    it("drops focus after a tap, so Space still only dashes", () => {
        renderLine();
        line().focus();
        fireEvent.click(line(), { detail: 1 });
        expect(line()).not.toHaveFocus();
    });

    it("keeps its presses away from the game canvas", () => {
        const onWindow = vi.fn();
        window.addEventListener("pointerdown", onWindow);
        renderLine();
        fireEvent.pointerDown(line());
        window.removeEventListener("pointerdown", onWindow);
        expect(onWindow).not.toHaveBeenCalled();
    });
});
