import { describe, expect, it } from "vitest";
import { screen, within } from "@testing-library/react";
import { renderWithProviders } from "@ui/test-utils/renderWithProviders";
import QuestBoard from "@components/QuestBoard";
import { freshQuests } from "@/lib/questBoard";

const quests = (status: Record<number, "done" | "paid">, forestKills = 0) => ({
    ...freshQuests(),
    status,
    forestKills,
});

describe("QuestBoard template", () => {
    it("lists the next three milestones with rewards and progress", () => {
        renderWithProviders(<QuestBoard />, {
            preloadedGame: { character: "Warrior", quests: quests({}, 4) },
        });
        const rows = within(screen.getByRole("list", { name: "Milestones" })).getAllByRole(
            "listitem"
        );
        expect(rows).toHaveLength(3);
        expect(rows[0]).toHaveTextContent("Kill 10 enemies in the Forest");
        expect(rows[0]).toHaveTextContent("4/10");
        expect(rows[0]).toHaveTextContent("50 coins");
    });

    it("pays a done milestone on opening and says so", () => {
        const { store } = renderWithProviders(<QuestBoard />, {
            preloadedGame: { character: "Warrior", coins: 0, quests: quests({ 1: "done" }) },
        });
        expect(store.getState().game.coins).toBe(50);
        expect(store.getState().game.quests.status[1]).toBe("paid");
        expect(screen.getByRole("status")).toHaveTextContent("50 coins");
    });

    it("says when the ladder is complete", () => {
        const all = Object.fromEntries([...Array(14).keys()].map((i) => [i + 1, "paid" as const]));
        renderWithProviders(<QuestBoard />, {
            preloadedGame: { character: "Warrior", quests: quests(all) },
        });
        expect(screen.getByText(/All milestones complete/)).toBeInTheDocument();
    });
});
