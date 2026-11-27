import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "@ui/test-utils/renderWithProviders";
import { ABILITY_SLOTS, SPELL_DEFS } from "@/types/game";
import type { PassiveType, SpellType } from "@/types/game";
import AbilityCard from "./AbilityCard";
import ScrollTooltip from "./ScrollTooltip";

vi.mock("react-tooltip", () => ({
    Tooltip: ({ children }: { children: React.ReactNode }) => <div role="tooltip">{children}</div>,
}));

// Passives S3 (#904, docs/specs/passives.md → Rules: estimates include
// passives): the ability card and scroll tooltip show the cost and cooldown
// with the equipped passives' reductions. Rewind: 80 mana / 30 rage, 30 s.

const slots = <T,>(...ids: T[]): (T | null)[] => [
    ...ids,
    ...Array<null>(ABILITY_SLOTS - ids.length).fill(null),
];

const withPassives = (...passives: PassiveType[]) => ({
    preloadedGame: {
        character: "Mage" as const,
        abilityLoadout: slots<SpellType>("Fireball"),
        learnedPassives: passives,
        passiveLoadout: slots(...passives),
    },
});

const card = () => screen.getByTestId("ability-card");

describe("AbilityCard: passive cost and cooldown", () => {
    afterEach(() => {
        delete SPELL_DEFS.Fireball.alternate;
    });

    it("shows the full cost and cooldown with no passives", () => {
        renderWithProviders(<AbilityCard spell="Rewind" level={1} resourceType="mana" />);
        expect(card()).toHaveTextContent("Cost80 mana");
        expect(card()).toHaveTextContent("Cooldown30s");
    });

    it("shows Thrift's cheaper cost and Arcane Flow's shorter cooldown", () => {
        renderWithProviders(
            <AbilityCard spell="Rewind" level={1} resourceType="rage" />,
            withPassives("Thrift", "ArcaneFlow")
        );
        expect(card()).toHaveTextContent("Cost28 rage");
        expect(card()).toHaveTextContent("Cooldown28.2s");
    });

    it("reduces a two-state slot's alternate state too", () => {
        SPELL_DEFS.Fireball.alternate = {
            name: "Test Command",
            icon_name: "icon_0000_test",
            cost: { rage: 5, mana: 20, energy: 10 },
            cooldown: 5,
            energyCooldown: 0,
            targetKind: "enemy",
        };
        renderWithProviders(
            <AbilityCard spell="Fireball" level={1} resourceType="mana" />,
            withPassives("Thrift", "ArcaneFlow")
        );
        const alternate = screen.getByTestId("ability-card-alternate");
        expect(alternate).toHaveTextContent("Cost19 mana");
        expect(alternate).toHaveTextContent("Cooldown4.7s");
    });

    it("the scroll tooltip shows the reduced cost and cooldown", () => {
        const status = { state: "learn" as const, readable: true, hint: "Read" };
        renderWithProviders(
            <ScrollTooltip id="t" spell="Rewind" level={1} status={status} resource="Mana" />,
            withPassives("Thrift", "ArcaneFlow")
        );
        expect(screen.getByRole("tooltip")).toHaveTextContent("Cost 76 mana · Cooldown 28.2s");
    });
});
