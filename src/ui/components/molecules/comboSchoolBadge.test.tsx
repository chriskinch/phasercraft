import React from "react";
import { describe, it, expect, vi } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders as render } from "@ui/test-utils/renderWithProviders";
import AbilityCard from "./AbilityCard";
import ScrollTooltip from "./ScrollTooltip";

// Combo-school spells (#694): the ability card and scroll tooltip show a
// combo school's badge. Test-only def: Fireball's retagged to flare.
vi.mock("@/types/game", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/types/game")>();
    return {
        ...actual,
        SPELL_DEFS: {
            ...actual.SPELL_DEFS,
            Fireball: { ...actual.SPELL_DEFS.Fireball, school: "flare" },
        },
    };
});

vi.mock("react-tooltip", () => ({
    Tooltip: ({ children }: { children: React.ReactNode }) => <div role="tooltip">{children}</div>,
}));

describe("combo-school badge", () => {
    it("shows on the ability card", () => {
        render(<AbilityCard spell="Fireball" level={1} resourceType="mana" />);
        expect(screen.getByText("Flare")).toHaveAttribute("data-school", "flare");
    });

    it("shows on the scroll tooltip", () => {
        const status = { state: "offClass" as const, readable: false, hint: "Needs" };
        render(<ScrollTooltip id="t" spell="Fireball" level={1} status={status} />);
        expect(screen.getByText("Flare")).toHaveAttribute("data-school", "flare");
    });
});
