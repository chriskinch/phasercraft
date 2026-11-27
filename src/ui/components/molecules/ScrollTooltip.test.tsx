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

describe("ScrollTooltip for a passive scroll (#893)", () => {
    const learn = { state: "learn" as const, readable: true, hint: "Learns Kindling." };
    const off = { state: "offSchool" as const, readable: false, hint: "Light school only." };

    it("shows name, tier and school, stat lines, augment and a purple hint", () => {
        renderWithProviders(<ScrollTooltip id="t" passive="Kindling" status={learn} />);
        const tip = screen.getByRole("tooltip");
        expect(within(tip).getByRole("heading")).toHaveTextContent("Kindling Scroll");
        expect(tip).toHaveTextContent("Epic passive · Fire");
        expect(within(tip).getByText("Fire")).not.toHaveAttribute("data-muted");
        expect(within(tip).getByRole("listitem")).toHaveTextContent("+10% Magic power");
        expect(tip).toHaveTextContent(/Fire spell hits apply a short burn/);
        const hint = within(tip).getByTestId("scroll-hint");
        expect(hint).toHaveTextContent("Learns Kindling.");
        expect(hint.className).toMatch(/readable/);
        // Tier-coloured border, as gear tooltips.
        expect(within(tip).getByTestId("passive-scroll-card").style.borderColor).toBe("#9900ff");
    });

    it("greys the school badge and shows a red hint when off-school", () => {
        renderWithProviders(<ScrollTooltip id="t" passive="Radiance" status={off} />);
        const tip = screen.getByRole("tooltip");
        expect(within(tip).getByText("Light")).toHaveAttribute("data-muted", "true");
        expect(within(tip).getByTestId("scroll-hint").className).toMatch(/blocked/);
    });

    it("has no school or augment for a stat passive; names a legendary's ability", () => {
        const { unmount } = renderWithProviders(
            <ScrollTooltip id="t" passive="KeenEye" status={learn} />
        );
        let tip = screen.getByRole("tooltip");
        expect(tip).toHaveTextContent("Fine passive");
        expect(tip.querySelector("[data-school]")).toBeNull();
        expect(
            within(tip)
                .getAllByRole("listitem")
                .map((li) => li.textContent)
        ).toEqual(["+3 Crit chance", "+10% Crit damage"]);
        unmount();

        renderWithProviders(<ScrollTooltip id="t" passive="Explosive" status={learn} />);
        tip = screen.getByRole("tooltip");
        expect(tip).toHaveTextContent("Legendary passive · Fire");
        expect(tip).toHaveTextContent("Fireball: Explodes on impact for 60% splash.");
    });
});
