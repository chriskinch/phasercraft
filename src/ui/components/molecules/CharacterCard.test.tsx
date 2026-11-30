import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { renderWithProviders } from "@ui/test-utils/renderWithProviders";
import { writeSettings, DEFAULT_SETTINGS } from "@services/settingsStorage";
import { STARTER_ITEMS, starterScrolls } from "@store/gameReducer";
import { PASSIVE_TYPES } from "@/types/game";
import CharacterCard from "./CharacterCard";

// Starting a new game applies the Starter items setting before the run begins.

beforeEach(() => {
    localStorage.clear();
});

afterEach(() => {
    localStorage.clear();
});

describe("CharacterCard", () => {
    it("starts with an empty purse and no parts while Starter items is off", () => {
        const { store } = renderWithProviders(<CharacterCard type="Cleric" />);

        fireEvent.click(screen.getByRole("button", { name: "Cleric" }));

        const game = store.getState().game;
        expect(game.coins).toBe(0);
        expect(game.components).toEqual([]);
        expect(game.specials).toEqual({});
        expect(game.scrolls).toEqual({});
        expect(game.character).toBe("Cleric");
    });

    it("grants the starter kit while Starter items is on", () => {
        writeSettings({ ...DEFAULT_SETTINGS, godMode: true, starterItems: true });
        const { store } = renderWithProviders(<CharacterCard type="Cleric" />);

        fireEvent.click(screen.getByRole("button", { name: "Cleric" }));

        const game = store.getState().game;
        expect(game.coins).toBe(STARTER_ITEMS.coins);
        expect(game.components.length).toBeGreaterThan(0);
        expect(Object.values(game.specials)).toContain(STARTER_ITEMS.specialsEach);
        expect(game.character).toBe("Cleric");
        // Granted after the class is set, so the starter scrolls survive its seed.
        expect(game.scrolls).toEqual(starterScrolls("Cleric"));
        expect(Object.keys(game.scrolls).length).toBeGreaterThan(0);
    });

    it("learns every passive on a new game while All passives is on", () => {
        writeSettings({ ...DEFAULT_SETTINGS, godMode: true, allPassives: true });
        const { store } = renderWithProviders(<CharacterCard type="Mage" />);

        fireEvent.click(screen.getByRole("button", { name: "Mage" }));

        expect(store.getState().game.learnedPassives).toHaveLength(PASSIVE_TYPES.length);
    });

    it("learns no passives on a new game while All passives is off", () => {
        const { store } = renderWithProviders(<CharacterCard type="Mage" />);

        fireEvent.click(screen.getByRole("button", { name: "Mage" }));

        expect(store.getState().game.learnedPassives).toEqual([]);
    });
});
