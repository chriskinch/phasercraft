// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "@ui/test-utils/renderWithProviders";
import CharacterSummary from "./CharacterSummary";

const level = { currentLevel: 7, xpRemaining: 3, toNextLevel: 40 };

describe("CharacterSummary", () => {
    it("shows Lv N with the ascended title", () => {
        renderWithProviders(<CharacterSummary />, {
            preloadedGame: {
                character: "Mage",
                ascension: { class: "wizard", second: "Mage" },
                level,
                stats: {} as never,
            },
        });
        const heading = screen.getByRole("heading", { name: "Level 7" });
        expect(heading).toHaveTextContent("Lv 7");
        expect(screen.getByRole("heading", { name: "Wizard" })).toBeInTheDocument();
    });

    it("shows the base class when not ascended", () => {
        renderWithProviders(<CharacterSummary />, {
            preloadedGame: { character: "Cleric", level, stats: {} as never },
        });
        expect(screen.getByText("Cleric")).toBeInTheDocument();
        expect(screen.queryByRole("heading", { level: 3 })).toBeNull();
    });

    it("renders XP, HP and RP bars beside the portrait", () => {
        renderWithProviders(<CharacterSummary />, {
            preloadedGame: { character: "Cleric", level, stats: {} as never },
        });
        expect(screen.getByAltText("This is you!")).toHaveAttribute("src", "UI/player/cleric.gif");
        const labels = Array.from(document.querySelectorAll("label"), (l) => l.textContent);
        expect(labels).toEqual(["XP", "HP", "RP"]);
    });
});
