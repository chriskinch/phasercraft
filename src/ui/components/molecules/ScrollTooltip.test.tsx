import React from "react";
import { describe, it, expect, vi } from "vitest";
import { screen, within } from "@testing-library/react";
import { renderWithProviders } from "@ui/test-utils/renderWithProviders";
import ScrollTooltip from "./ScrollTooltip";
import ScrollsGrid from "./ScrollsGrid";
import { SPELL_DEFS } from "@/types/game";
import type { PlayerStats } from "@/types/game";

vi.mock("react-tooltip", () => ({
    Tooltip: ({ children }: { children: React.ReactNode }) => <div role="tooltip">{children}</div>,
}));

const status = { state: "learn" as const, readable: true, hint: "Read" };

describe("ScrollTooltip cost", () => {
    // Player stats store the resource capitalised ("Rage"); the cast charges
    // SPELL_DEFS cost[resource.name] (lowercase), so the label must match it.
    it.each([
        ["Rage", "rage"],
        ["Mana", "mana"],
        ["Energy", "energy"],
    ] as const)("shows the %s cost the cast charges", (stored, key) => {
        renderWithProviders(
            <ScrollTooltip id="t" spell="AimedShot" level={1} status={status} resource={stored} />
        );
        expect(screen.getByRole("tooltip")).toHaveTextContent(
            `Cost ${SPELL_DEFS.AimedShot.cost[key]} ${key} · Cooldown`
        );
    });

    it("ScrollsGrid passes a Warrior's rage through to the tooltip", () => {
        renderWithProviders(<ScrollsGrid selectedKey={null} onSelect={() => {}} />, {
            preloadedGame: {
                character: "Warrior",
                stats: { resource_type: "Rage" } as PlayerStats,
                scrolls: { AimedShot: { 1: 1 } },
            },
        });
        const tip = screen.getAllByRole("tooltip")[0];
        expect(within(tip!).getByText(/^Cost /)).toHaveTextContent(
            `Cost ${SPELL_DEFS.AimedShot.cost.rage} rage`
        );
    });
});
