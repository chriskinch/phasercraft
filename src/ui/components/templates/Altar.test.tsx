import { describe, it, expect } from "vitest";
import { fireEvent, screen, within } from "@testing-library/react";
import { renderWithProviders } from "@ui/test-utils/renderWithProviders";
import Altar from "@components/Altar";
import type { GameState } from "@store/gameReducer";

// The altar's path picker: every path previewed (name, portrait, schools
// gained), and confirming only requests the trial — it never ascends.

const level50 = { currentLevel: 50, xpRemaining: 0, toNextLevel: 0 };

describe("Altar template", () => {
    it("previews all 5 paths with their ascended names and portraits", () => {
        renderWithProviders(<Altar />, {
            preloadedGame: { character: "Warrior", level: level50 },
        });

        const paths = within(screen.getByRole("list", { name: "Ascension paths" }));
        for (const title of ["Paladin", "Enchanter", "Death Knight", "Warden", "Knight"]) {
            expect(paths.getByText(title)).toBeInTheDocument();
        }
        expect(document.querySelector('img[src="UI/player/death-knight.gif"]')).not.toBeNull();
    });

    it("shows the schools each path gains as school badges", () => {
        renderWithProviders(<Altar />, {
            preloadedGame: { character: "Warrior", level: level50 },
        });

        const knight = screen.getByRole("list", { name: "Knight schools gained" });
        const schools = [...knight.querySelectorAll("[data-school]")].map((el) =>
            el.getAttribute("data-school")
        );
        expect(schools).toEqual(["beam", "flare", "lightning"]);
    });

    it("needs a pick before the trial can begin", () => {
        renderWithProviders(<Altar />, {
            preloadedGame: { character: "Warrior", level: level50 },
        });

        expect(screen.getByRole("button", { name: "Begin Trial" })).toBeDisabled();
    });

    it("confirming requests the trial and closes the overlay, without ascending", () => {
        const { store } = renderWithProviders(<Altar />, {
            preloadedGame: {
                character: "Warrior",
                level: level50,
                showUi: true,
                menu: "altar",
            },
        });

        fireEvent.click(screen.getByText("Paladin"));
        fireEvent.click(screen.getByRole("button", { name: "Begin Trial" }));

        const game = store.getState().game;
        expect(game.trialRequest).toBe("Cleric");
        expect(game.ascension).toBeNull();
        expect(game.showUi).toBe(false);
    });

    describe("respec mode (ascended)", () => {
        // A Paladin (Warrior × Cleric) in town.
        const paladin = { class: "paladin" as const, second: "Cleric" as const };
        const ascended = (coins: number, prisms: number): Partial<GameState> => ({
            character: "Warrior" as const,
            level: level50,
            ascension: paladin,
            currentArea: "town",
            coins,
            specials: prisms > 0 ? { "soul-prism": prisms } : {},
            showUi: true,
            menu: "altar" as const,
        });

        it("shows all 5 paths with the current one marked and not pickable", () => {
            renderWithProviders(<Altar />, { preloadedGame: ascended(1000, 1) });

            const paths = within(screen.getByRole("list", { name: "Ascension paths" }));
            for (const title of ["Paladin", "Enchanter", "Death Knight", "Warden", "Knight"]) {
                expect(paths.getByText(title)).toBeInTheDocument();
            }
            expect(screen.getByRole("list", { name: "Knight schools gained" })).toBeInTheDocument();
            const current = screen.getByText("Current").closest("button");
            expect(current).toHaveTextContent("Paladin");
            expect(current).toBeDisabled();
            expect(screen.getAllByText("Current")).toHaveLength(1);
            expect(screen.queryByRole("button", { name: "Begin Trial" })).toBeNull();
        });

        it("shows the cost with have/need", () => {
            renderWithProviders(<Altar />, { preloadedGame: ascended(1234, 2) });

            const cost = within(screen.getByRole("list", { name: "Respec cost" }));
            expect(cost.getByText("Coins: 1234 / 1000")).toBeInTheDocument();
            expect(cost.getByText("Soul Prism: 2 / 1")).toBeInTheDocument();
        });

        it("disables confirm with a Need hint when short on coins or prism", () => {
            renderWithProviders(<Altar />, { preloadedGame: ascended(700, 0) });

            fireEvent.click(screen.getByText("Knight"));
            expect(screen.getByRole("button", { name: "Respec" })).toBeDisabled();
            expect(screen.getByText("Need 300 more coins, 1 more Soul Prism.")).toBeInTheDocument();
        });

        it("disables confirm when short on the prism alone", () => {
            renderWithProviders(<Altar />, { preloadedGame: ascended(5000, 0) });

            fireEvent.click(screen.getByText("Knight"));
            expect(screen.getByRole("button", { name: "Respec" })).toBeDisabled();
            expect(screen.getByText("Need 1 more Soul Prism.")).toBeInTheDocument();
        });

        it("needs a new pick: the current path can't be confirmed", () => {
            renderWithProviders(<Altar />, { preloadedGame: ascended(1000, 1) });

            expect(screen.getByRole("button", { name: "Respec" })).toBeDisabled();
            fireEvent.click(screen.getByText("Paladin"));
            expect(screen.getByRole("button", { name: "Respec" })).toBeDisabled();
        });

        it("confirming pays and applies the new path at once, with no trial", () => {
            const { store } = renderWithProviders(<Altar />, {
                preloadedGame: ascended(1200, 1),
            });

            fireEvent.click(screen.getByText("Knight"));
            fireEvent.click(screen.getByRole("button", { name: "Respec" }));

            const game = store.getState().game;
            expect(game.ascension).toEqual({ class: "knight", second: "Warrior" });
            expect(game.coins).toBe(200);
            expect(game.specials["soul-prism"]).toBeUndefined();
            expect(game.trialRequest).toBeNull();
            expect(game.showUi).toBe(false);
        });
    });
});
