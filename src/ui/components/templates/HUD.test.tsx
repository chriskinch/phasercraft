import { describe, it, expect } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "@ui/test-utils/renderWithProviders";
import HUD from "@components/HUD";

describe("HUD level readout", () => {
    it("shows the XP bar below the level cap", () => {
        const { container } = renderWithProviders(<HUD />, {
            preloadedGame: { level: { currentLevel: 99, xpRemaining: 5, toNextLevel: 10890 } },
        });
        expect(screen.getByText("LV 99")).toBeInTheDocument();
        expect(screen.queryByText("MAX")).not.toBeInTheDocument();
        expect(container.querySelectorAll("[style*='--bar-pct']")).toHaveLength(1);
    });

    it("shows MAX instead of the XP bar at level 100", () => {
        const { container } = renderWithProviders(<HUD />, {
            preloadedGame: { level: { currentLevel: 100, xpRemaining: 0, toNextLevel: 11000 } },
        });
        expect(screen.getByText("LV 100")).toBeInTheDocument();
        expect(screen.getByText("MAX")).toBeInTheDocument();
        expect(container.querySelectorAll("[style*='--bar-pct']")).toHaveLength(0);
    });
});

describe("HUD coin purse", () => {
    const level = { currentLevel: 3, xpRemaining: 5, toNextLevel: 100 };

    it("shows the coin balance top-right, in the XP bar's row, outside town", () => {
        renderWithProviders(<HUD />, {
            preloadedGame: { level, coins: 42, currentArea: "forest" },
        });
        expect(screen.getByTestId("hud-coins")).toHaveTextContent("42");
    });

    it("hides the coin purse in town", () => {
        renderWithProviders(<HUD />, {
            preloadedGame: { level, coins: 42, currentArea: "town" },
        });
        expect(screen.queryByTestId("hud-coins")).not.toBeInTheDocument();
    });
});
