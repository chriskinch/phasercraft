import { describe, it, expect } from "vitest";
import { fireEvent, screen, within } from "@testing-library/react";
import { renderWithProviders } from "@ui/test-utils/renderWithProviders";
import Altar from "@components/Altar";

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
});
