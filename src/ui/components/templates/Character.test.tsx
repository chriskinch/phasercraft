import { describe, it, expect, afterEach, beforeEach } from "vitest";
import { screen, within, fireEvent } from "@testing-library/react";
import { renderWithProviders, makeTestStore } from "@ui/test-utils/renderWithProviders";
import Character from "@components/Character";
import { readSave, writeSave } from "@services/saveStorage";
import { xpToReachLevel } from "@/lib/playerLevel";
import Save from "./Save";

const schools = () =>
    within(screen.getByRole("list", { name: "Schools" }))
        .getAllByRole("listitem")
        .map((li) => li.textContent);

describe("Character template schools", () => {
    it("lists a Warrior's schools as badges", () => {
        renderWithProviders(<Character />, { preloadedGame: { character: "Warrior" } });
        expect(schools()).toEqual(["Arcane", "Fire"]);
    });

    it("lists every Mage school as a school badge", () => {
        renderWithProviders(<Character />, { preloadedGame: { character: "Mage" } });
        expect(schools()).toEqual(["Fire", "Frost", "Arcane", "Earth"]);
        expect(screen.getByText("Frost")).toHaveAttribute("data-school", "frost");
    });

    it("ascended: shows the ascended title, portrait and schools", () => {
        renderWithProviders(<Character />, {
            preloadedGame: {
                character: "Cleric",
                ascension: { class: "priest", second: "Cleric" },
            },
        });
        expect(screen.getByRole("heading", { name: "Priest" })).toBeInTheDocument();
        expect(screen.getByAltText("This is you!")).toHaveAttribute("src", "UI/player/priest.gif");
        expect(schools()).toEqual(["Divine", "Fire", "Flare", "Holy", "Light"]);
    });

    it("not ascended: no ascended title", () => {
        renderWithProviders(<Character />, { preloadedGame: { character: "Cleric" } });
        expect(screen.queryByRole("heading", { level: 3 })).toBeNull();
    });

    it("shows no schools without a character", () => {
        renderWithProviders(<Character />, { preloadedGame: { character: null } });
        expect(screen.queryByRole("list", { name: "Schools" })).toBeNull();
    });
});

describe("savedXp", () => {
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

            const { store, rerender, container } = renderWithProviders(<Save />);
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
});
