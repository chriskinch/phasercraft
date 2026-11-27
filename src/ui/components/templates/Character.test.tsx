import { describe, it, expect, afterEach, beforeEach } from "vitest";
import { act, screen, within, fireEvent } from "@testing-library/react";
import { ABILITY_SLOTS } from "@/types/game";
import type { PassiveType } from "@/types/game";
import { equipPassive } from "@store/gameReducer";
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

describe("Character template passive totals (F9)", () => {
    const passives = (
        loadout: (PassiveType | null)[],
        learned: PassiveType[] = loadout.filter((id): id is PassiveType => id !== null)
    ) => ({
        character: "Mage" as const,
        currentArea: "town",
        // Level 50: every passive slot open.
        level: { currentLevel: 50, xpRemaining: 0, toNextLevel: 0 },
        learnedPassives: learned,
        passiveLoadout: [...loadout, ...Array<null>(ABILITY_SLOTS - loadout.length).fill(null)],
    });
    const rows = () =>
        Array.from(
            within(screen.getByRole("region", { name: "From passives" })).getAllByRole("term"),
            (dt) => `${dt.textContent} ${dt.nextElementSibling?.textContent}`
        );

    it("hides the column with no passives, or none with a passive-only stat", () => {
        renderWithProviders(<Character />, { preloadedGame: passives([]) });
        expect(screen.queryByRole("region", { name: "From passives" })).toBeNull();
        renderWithProviders(<Character />, { preloadedGame: passives(["Brawn"]) });
        expect(screen.queryByRole("region", { name: "From passives" })).toBeNull();
    });

    it("lists only the non-zero stacked totals", () => {
        renderWithProviders(<Character />, {
            preloadedGame: passives(["Stoneskin", "IronWill", "Assassin", "Patience"]),
        });
        expect(rows()).toEqual(["CC reduction: 20%", "crit damage: +20%", "effect duration: +15%"]);
    });

    it("updates live when a passive is equipped or removed", () => {
        const { store } = renderWithProviders(<Character />, {
            preloadedGame: passives(["Stoneskin"], ["Stoneskin", "ArcaneFlow"]),
        });
        expect(rows()).toEqual(["CC reduction: 5%"]);
        act(() => {
            store.dispatch(equipPassive(1, "ArcaneFlow"));
        });
        expect(rows()).toEqual(["cooldown reduction: 6%", "CC reduction: 5%"]);
        act(() => {
            store.dispatch(equipPassive(0, null));
            store.dispatch(equipPassive(1, null));
        });
        expect(screen.queryByRole("region", { name: "From passives" })).toBeNull();
    });

    it("rounds the passive-scaled stats to their display precision", () => {
        renderWithProviders(<Character />, {
            preloadedGame: {
                character: "Mage",
                stats: {
                    magic_power: 116.6,
                    critical_chance: 13.2149,
                    health_max: 848.7,
                    resource_max: 565.5,
                    resource_regen_rate: 0.2,
                    resource_regen_value: 2.2,
                },
            },
        });
        const value = (label: string) => screen.getByText(label).nextElementSibling?.textContent;
        expect(value("magic power:")).toBe("117");
        expect(value("critical chance:")).toBe("13.21%");
        expect(value("resource regen rate:")).toBe("0.2s");
        expect(value("resource regen value:")).toBe("2.2");
        expect(screen.getByText("HP").parentElement?.textContent).toContain("849");
        expect(screen.getByText("RP").parentElement?.textContent).toContain("566");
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
