import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { makeTestStore, renderWithProviders } from "@ui/test-utils/renderWithProviders";
import { readSave, writeSave } from "@services/saveStorage";
import { xpToReachLevel } from "@/lib/playerLevel";
import Character from "./Character";
import Save from "./Save";

beforeEach(() => localStorage.clear());
afterEach(() => localStorage.clear());

describe("Character XP from a loaded save", () => {
    it.each([
        [260.499999999999, "260"],
        [260.599999999999, "261"],
    ])("rounds saved XP %s only in the readout", (xpRemaining, displayed) => {
        const level = { currentLevel: 22, xpRemaining, toNextLevel: 704 };
        const xp = xpToReachLevel(22) + xpRemaining;
        const saved = makeTestStore({
            character: "Occultist",
            ascension: { class: "assassin", second: "Ranger" },
            saveSlot: "slot_a",
            xp,
            level,
        }).getState();
        expect(writeSave("slot_a", saved)).toBe(true);

        const { store, rerender, container } = renderWithProviders(<Save load />);
        fireEvent.click(screen.getByRole("button", { name: "Load" }));
        rerender(<Character />);

        expect(screen.getByRole("heading", { name: "Level 22" })).toBeInTheDocument();
        expect(screen.getByRole("heading", { name: "Assassin" })).toBeInTheDocument();
        const label = Array.from(container.querySelectorAll("label")).find(
            (element) => element.textContent === "XP"
        );
        expect(label).toBeDefined();
        const bar = label!.parentElement!;
        expect(Array.from(bar.querySelectorAll("span"), (span) => span.textContent)).toEqual([
            displayed,
            "704",
        ]);
        expect(bar.style.getPropertyValue("--bar-pct")).toBe(String(xpRemaining / 704));
        expect(store.getState().game.xp).toBe(xp);
        expect(store.getState().game.level).toEqual(level);
        expect(readSave("slot_a")?.game.level).toEqual(level);
        expect(readSave("slot_a")?.game.xp).toBe(xp);
    });
});
