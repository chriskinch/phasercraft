import { describe, it, expect } from "vitest";
import { screen, within } from "@testing-library/react";
import { renderWithProviders } from "@ui/test-utils/renderWithProviders";
import PassiveCard from "@components/PassiveCard";
import { PASSIVE_DEFS } from "@/types/game";
import type { PlayerStats } from "@/types/game";

const game = {
    character: "Mage" as const,
    stats: { resource_type: "Mana", magic_power: 100 } as PlayerStats,
};
const card = () => screen.getByTestId("passive-card");

describe("PassiveCard", () => {
    it("shows the empty text without a passive", () => {
        renderWithProviders(<PassiveCard passive={null} />, { preloadedGame: game });
        expect(card()).toHaveTextContent("Tap a slot to see its passive.");
    });

    it("stat passive: tier line without a school, stat lines, tier border", () => {
        renderWithProviders(<PassiveCard passive="KeenEye" />, { preloadedGame: game });
        expect(within(card()).getByRole("heading", { name: "Keen Eye" })).toBeInTheDocument();
        expect(card()).toHaveTextContent("Fine passive");
        expect(card()).not.toHaveTextContent("·");
        expect(card().style.getPropertyValue("--level-color")).toBe("#00dd00");
        const stats = within(card()).getByRole("list", { name: "Stats" });
        expect(within(stats).getAllByRole("listitem")).toHaveLength(2);
        expect(card()).not.toHaveTextContent("Augments");
    });

    it("epic: school badge, stats and the augment text", () => {
        renderWithProviders(<PassiveCard passive="Kindling" />, { preloadedGame: game });
        expect(card()).toHaveTextContent("Epic passive · Fire");
        expect(card()).toHaveTextContent(PASSIVE_DEFS.Kindling.effect);
        expect(card().style.getPropertyValue("--level-color")).toBe("#9900ff");
        expect(within(card()).getByText("Fire")).not.toHaveAttribute("data-greyed");
    });

    it("legendary: Augments [icon] <Ability> and the ability's estimate", () => {
        renderWithProviders(<PassiveCard passive="Explosive" abilityLevel={2} />, {
            preloadedGame: game,
        });
        expect(card()).toHaveTextContent("Legendary passive · Fire");
        expect(card()).toHaveTextContent(PASSIVE_DEFS.Explosive.effect);
        expect(card()).toHaveTextContent("Augments Fireball");
        expect(card().querySelector('[data-icon="icon_0017_fire-ball"]')).not.toBeNull();
        expect(
            within(screen.getByTestId("passive-estimate")).getByRole("list", {
                name: "Current effect values",
            })
        ).toHaveTextContent(/Damage/);
    });

    it("inactive: the red reason line; off-school greys the badge", () => {
        renderWithProviders(
            <PassiveCard passive="Radiance" inactiveReason="Needs the Light school" offSchool />,
            { preloadedGame: game }
        );
        expect(card()).toHaveTextContent("Needs the Light school");
        expect(within(card()).getByText("Light")).toHaveAttribute("data-greyed", "true");
    });

    it("shows the picker note", () => {
        renderWithProviders(<PassiveCard passive="Brawn" note="Equipped in slot 3" />, {
            preloadedGame: game,
        });
        expect(card()).toHaveTextContent("Equipped in slot 3");
    });
});
