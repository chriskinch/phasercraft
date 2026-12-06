import { describe, it, expect } from "vitest";
import { act, fireEvent, screen, within } from "@testing-library/react";
import { renderWithProviders } from "@ui/test-utils/renderWithProviders";
import Abilities from "@components/Abilities";
import { configureStore } from "@reduxjs/toolkit";
import { gameReducer, setCurrentArea } from "@store/gameReducer";
import { markPassivesNew, runtimeReducer, setAbilityState } from "@store/runtimeReducer";
import type { GameState } from "@store/gameReducer";
import type { PlayerStats } from "@/types/game";

const mage = (overrides: Partial<GameState> = {}): Partial<GameState> => ({
    character: "Mage",
    currentArea: "town",
    stats: { resource_type: "Mana" } as PlayerStats,
    learnedSpells: { Fireball: 2, Frostbolt: 1, ManaShield: 3 },
    abilityLoadout: ["Fireball", "Frostbolt", null, "ManaShield", null],
    // Level 50: every passive slot open (slots unlock at L10/20/30/40/50).
    level: { currentLevel: 50, xpRemaining: 0, toNextLevel: 0 },
    ...overrides,
});

const atLevel = (currentLevel: number) => ({ currentLevel, xpRemaining: 0, toNextLevel: 0 });

const slot = (n: number) => screen.getByRole("button", { name: new RegExp(`^Slot ${n}:`) });
const passiveSlot = (n: number) =>
    screen.getByRole("button", { name: new RegExp(`^Passive slot ${n}:`) });
const card = () => screen.getByTestId("ability-card");
const passiveCard = () => screen.getByTestId("passive-card");

describe("Abilities template", () => {
    it("shows the live state's icon and details, restoring Summon when the runtime state clears", () => {
        const game = gameReducer(undefined, { type: "@@INIT" });
        const store = configureStore({
            reducer: { game: gameReducer, runtime: runtimeReducer },
            preloadedState: {
                game: {
                    ...game,
                    ...mage({
                        learnedSpells: { SummonBeast: 2 },
                        abilityLoadout: ["SummonBeast", null, null, null, null],
                    }),
                },
            },
        });
        renderWithProviders(<Abilities />, { store });
        expect(slot(1)).toHaveAccessibleName("Slot 1: Summon Beast");
        act(() => {
            store.dispatch(setAbilityState({ spell: "SummonBeast", state: "alternate" }));
        });
        expect(slot(1)).toHaveAccessibleName("Slot 1: Command");
        expect(slot(1).querySelector('[data-icon="icon_0034_command-beast"]')).not.toBeNull();
        expect(within(card()).getByRole("heading", { name: "Command" })).toBeInTheDocument();
        expect(card()).toHaveTextContent("Command your beast to attack your target");
        expect(card()).toHaveTextContent("Cost20 mana");
        expect(card()).toHaveTextContent("Cooldown5s");
        expect(card()).toHaveTextContent("RangeUnlimited");
        expect(card()).not.toHaveTextContent("Switches to");
        act(() => {
            store.dispatch(setAbilityState({ spell: "SummonBeast", state: "primary" }));
        });
        expect(slot(1)).toHaveAccessibleName("Slot 1: Summon Beast");
        expect(slot(1).querySelector('[data-icon="icon_0021_charm"]')).not.toBeNull();
        expect(card()).toHaveTextContent("Cost75 mana");
        expect(card()).toHaveTextContent("Cooldown30s");
    });

    it("renders the loadout: 5 active slots in HUD order, icons or +", () => {
        const { container } = renderWithProviders(<Abilities />, { preloadedGame: mage() });

        expect(screen.getAllByRole("button", { name: /^Slot \d:/ })).toHaveLength(5);
        expect(slot(1)).toHaveAccessibleName("Slot 1: Fireball");
        expect(slot(2)).toHaveAccessibleName("Slot 2: Frostbolt");
        expect(slot(3)).toHaveAccessibleName("Slot 3: empty");
        expect(slot(4)).toHaveAccessibleName("Slot 4: Barrier");
        expect(slot(3)).toHaveTextContent("+");
        expect(slot(1).querySelector("[data-icon]")).toHaveAttribute(
            "data-icon",
            "icon_0017_fire-ball"
        );
        // Bare icons only: no white loot face.
        expect(container.querySelector(`img[alt="Loot!"]`)).toBeNull();
    });

    it("at level 50 shows 5 open passive slots: no padlocks, no 'coming soon'", () => {
        renderWithProviders(<Abilities />, { preloadedGame: mage() });

        expect(screen.queryAllByTestId("locked-slot")).toHaveLength(0);
        expect(screen.queryByText(/coming soon/)).not.toBeInTheDocument();
        expect(screen.getByRole("heading", { name: "Passive" })).toBeInTheDocument();
        expect(screen.getAllByRole("button", { name: /^Passive slot \d:/ })).toHaveLength(5);
        expect(passiveSlot(1)).toHaveAccessibleName("Passive slot 1: empty");
        expect(passiveSlot(1)).toHaveTextContent("+");
    });

    it("at level 1 every passive slot is locked, labelled Lv 10 to Lv 50", () => {
        renderWithProviders(<Abilities />, { preloadedGame: mage({ level: atLevel(1) }) });

        expect(screen.queryAllByRole("button", { name: /^Passive slot \d:/ })).toHaveLength(0);
        const locked = screen.getAllByTestId("locked-slot");
        expect(locked.map((l) => l.textContent)).toEqual([
            "Lv 10",
            "Lv 20",
            "Lv 30",
            "Lv 40",
            "Lv 50",
        ]);
        expect(locked[0]).toHaveAccessibleName("Passive slot 1: locked until level 10");
        // The next unlock (Lv 10) is drawn darker than the rest.
        expect(locked.map((l) => /next/.test(l.className))).toEqual([
            true,
            false,
            false,
            false,
            false,
        ]);
    });

    it("at level 25 opens 2 passive slots and locks 3; the Lv 30 slot is next", () => {
        renderWithProviders(<Abilities />, {
            preloadedGame: mage({
                level: atLevel(25),
                learnedPassives: ["Brawn"],
                passiveLoadout: ["Brawn", null, null, null, null],
            }),
        });

        expect(screen.getAllByRole("button", { name: /^Passive slot \d:/ })).toHaveLength(2);
        expect(passiveSlot(1)).toHaveAccessibleName("Passive slot 1: Brawn");
        expect(passiveSlot(2)).toHaveAccessibleName("Passive slot 2: empty");
        const locked = screen.getAllByTestId("locked-slot");
        expect(locked.map((l) => l.textContent)).toEqual(["Lv 30", "Lv 40", "Lv 50"]);
        expect(locked.map((l) => /next/.test(l.className))).toEqual([true, false, false]);
        // Locked slots aren't buttons: tapping one selects nothing.
        fireEvent.click(locked[0]!);
        expect(slot(1)).toHaveAttribute("aria-pressed", "true");
        expect(screen.queryByTestId("passive-card")).not.toBeInTheDocument();
    });

    it("at level 10 opens slot 1 only", () => {
        renderWithProviders(<Abilities />, { preloadedGame: mage({ level: atLevel(10) }) });
        expect(screen.getAllByRole("button", { name: /^Passive slot \d:/ })).toHaveLength(1);
        expect(screen.getAllByTestId("locked-slot")).toHaveLength(4);
    });

    it("selects slot 1 by default and shows its card", () => {
        renderWithProviders(<Abilities />, { preloadedGame: mage() });

        expect(slot(1)).toHaveAttribute("aria-pressed", "true");
        expect(within(card()).getByRole("heading", { name: "Fireball" })).toBeInTheDocument();
        expect(card()).toHaveTextContent("Level 2 · Fire");
        expect(card()).toHaveTextContent("Cost50 mana");
        expect(card()).toHaveTextContent("Cooldown1s");
        expect(card()).toHaveTextContent("Range250");
        expect(card()).toHaveTextContent("Next: L3 · Damage: 81 per hit");
    });

    it("selecting a slot shows its ability card", () => {
        renderWithProviders(<Abilities />, { preloadedGame: mage() });

        fireEvent.click(slot(4));
        expect(slot(4)).toHaveAttribute("aria-pressed", "true");
        expect(slot(1)).toHaveAttribute("aria-pressed", "false");
        expect(within(card()).getByRole("heading", { name: "Barrier" })).toBeInTheDocument();
        expect(card()).toHaveTextContent("Level 3 · Arcane");
        expect(card()).toHaveTextContent("RangeSelf");
        // Max level: no next-level preview.
        expect(card()).not.toHaveTextContent("Next:");
    });

    it("an empty slot shows the empty card and Choose", () => {
        renderWithProviders(<Abilities />, { preloadedGame: mage() });

        fireEvent.click(slot(3));
        expect(card()).toHaveTextContent("Tap a slot to see its ability.");
        expect(screen.getByRole("button", { name: "Choose" })).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Remove" })).toBeDisabled();
    });

    it("Remove empties the selected slot", () => {
        const { store } = renderWithProviders(<Abilities />, { preloadedGame: mage() });

        fireEvent.click(slot(2));
        fireEvent.click(screen.getByRole("button", { name: "Remove" }));

        expect(store.getState().game.abilityLoadout).toEqual([
            "Fireball",
            null,
            null,
            "ManaShield",
            null,
        ]);
        expect(slot(2)).toHaveAccessibleName("Slot 2: empty");
        expect(screen.getByRole("button", { name: "Choose" })).toBeInTheDocument();
    });

    it("in a dungeon: shows the town note and disables Change/Remove; the card still works", () => {
        const { store } = renderWithProviders(<Abilities />, {
            preloadedGame: mage({ currentArea: "forest" }),
        });

        expect(screen.getByText("Change in town")).toBeInTheDocument();
        const change = screen.getByRole("button", { name: "Change" });
        expect(change).toBeDisabled();
        fireEvent.click(change);
        expect(screen.queryByTestId("ability-picker")).not.toBeInTheDocument();
        const remove = screen.getByRole("button", { name: "Remove" });
        expect(remove).toBeDisabled();
        fireEvent.click(remove);
        expect(store.getState().game.abilityLoadout[0]).toBe("Fireball");

        fireEvent.click(slot(2));
        expect(within(card()).getByRole("heading", { name: "Frostbolt" })).toBeInTheDocument();
    });

    it("shows the cost in the player's resource", () => {
        renderWithProviders(<Abilities />, {
            preloadedGame: mage({
                character: "Warrior",
                stats: { resource_type: "Rage" } as PlayerStats,
                learnedSpells: { Whirlwind: 1 },
                abilityLoadout: ["Whirlwind", null, null, null, null],
            }),
        });
        expect(card()).toHaveTextContent("Cost30 rage");
    });

    it("has no town note in town", () => {
        renderWithProviders(<Abilities />, { preloadedGame: mage() });
        expect(screen.queryByText("Change in town")).not.toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Remove" })).toBeEnabled();
    });
});

describe("Abilities picker", () => {
    // Mage with Fireball (slot 1), Frostbolt (slot 2), Barrier (slot 4)
    // slotted; Earth Shield learned but unslotted.
    const withSpare = (overrides: Partial<GameState> = {}) =>
        mage({
            learnedSpells: { Fireball: 2, Frostbolt: 1, ManaShield: 3, EarthShield: 1 },
            ...overrides,
        });
    const tile = (name: string) => screen.getByRole("button", { name: new RegExp(`^${name}`) });
    const open = (n: number) => {
        fireEvent.click(slot(n));
        fireEvent.click(screen.getByRole("button", { name: /^(Change|Choose)$/ }));
    };

    it("Change opens the picker for the slot; Back returns", () => {
        renderWithProviders(<Abilities />, { preloadedGame: withSpare() });

        open(2);
        expect(screen.getByText("Choose for slot 2")).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: /^Slot \d:/ })).not.toBeInTheDocument();
        // The slot's current spell is preselected.
        expect(tile("Frostbolt")).toHaveAttribute("aria-pressed", "true");
        expect(card()).toHaveTextContent("Equipped in slot 2");

        fireEvent.click(screen.getByRole("button", { name: "Back" }));
        expect(screen.queryByTestId("ability-picker")).not.toBeInTheDocument();
        expect(slot(2)).toHaveAttribute("aria-pressed", "true");
    });

    it("lists learned, usable spells: equipped first in slot order, then by name, then dormant", () => {
        renderWithProviders(<Abilities />, {
            preloadedGame: withSpare({
                // A dormant spell (Heal: light, not a Mage school) is listed last, disabled.
                learnedSpells: {
                    Fireball: 2,
                    Frostbolt: 1,
                    ManaShield: 3,
                    Invocation: 1,
                    EarthShield: 1,
                    Heal: 1,
                },
            }),
        });

        open(1);
        const names = within(screen.getByRole("group"))
            .getAllByRole("button")
            .map((b) => b.getAttribute("aria-label"));
        expect(names).toEqual([
            "Fireball, in slot 1",
            "Frostbolt, in slot 2",
            "Barrier, in slot 4",
            "Earth Shield",
            "Invocation",
            "Heal, needs the light school",
        ]);
    });

    describe("dormant spells (school lost on ascension/respec)", () => {
        // A Mage who learned Heal (light) while ascended, then lost light.
        const withDormant = (overrides: Partial<GameState> = {}) =>
            withSpare({
                learnedSpells: { Fireball: 2, Frostbolt: 1, ManaShield: 3, Heal: 2 },
                ...overrides,
            });

        it("shows a dormant spell greyed and aria-disabled", () => {
            renderWithProviders(<Abilities />, { preloadedGame: withDormant() });

            open(3);
            const heal = tile("Heal");
            expect(heal).toHaveAttribute("aria-disabled", "true");
            expect(heal.className).toMatch(/dormant/);
            expect(tile("Fireball")).not.toHaveAttribute("aria-disabled");
        });

        it("previews it with a Needs-the-school hint but can't equip it", () => {
            const { store } = renderWithProviders(<Abilities />, {
                preloadedGame: withDormant(),
            });

            open(3);
            fireEvent.click(tile("Heal"));
            expect(card()).toHaveTextContent("Needs the Light school.");
            const equip = screen.getByRole("button", { name: "Equip" });
            expect(equip).toBeDisabled();
            fireEvent.click(equip);
            expect(store.getState().game.abilityLoadout[2]).toBeNull();
        });

        it("becomes usable again once the school is regained (ascension changes)", () => {
            const { store } = renderWithProviders(<Abilities />, {
                preloadedGame: withDormant({
                    ascension: { class: "elementalist", second: "Cleric" },
                }),
            });

            open(3);
            expect(tile("Heal")).not.toHaveAttribute("aria-disabled");
            fireEvent.click(tile("Heal"));
            fireEvent.click(screen.getByRole("button", { name: "Equip" }));
            expect(store.getState().game.abilityLoadout[2]).toBe("Heal");
        });
    });

    it("equips into an empty slot", () => {
        const { store } = renderWithProviders(<Abilities />, { preloadedGame: withSpare() });

        open(3);
        expect(screen.getByText("Choose for slot 3")).toBeInTheDocument();
        expect(card()).toHaveTextContent("Tap an ability to see it.");
        expect(screen.getByRole("button", { name: "Equip" })).toBeDisabled();
        fireEvent.click(tile("Earth Shield"));
        expect(within(card()).getByRole("heading", { name: "Earth Shield" })).toBeInTheDocument();
        expect(card()).not.toHaveTextContent("Equipped in slot");
        fireEvent.click(screen.getByRole("button", { name: "Equip" }));

        expect(store.getState().game.abilityLoadout).toEqual([
            "Fireball",
            "Frostbolt",
            "EarthShield",
            "ManaShield",
            null,
        ]);
        expect(screen.queryByTestId("ability-picker")).not.toBeInTheDocument();
        expect(slot(3)).toHaveAccessibleName("Slot 3: Earth Shield");
        expect(slot(3)).toHaveAttribute("aria-pressed", "true");
    });

    it("Swap trades places with the spell's other slot", () => {
        const { store } = renderWithProviders(<Abilities />, { preloadedGame: withSpare() });

        open(1);
        fireEvent.click(tile("Barrier"));
        expect(card()).toHaveTextContent("Equipped in slot 4");
        expect(screen.queryByRole("button", { name: "Equip" })).not.toBeInTheDocument();
        fireEvent.click(screen.getByRole("button", { name: "Swap" }));

        expect(store.getState().game.abilityLoadout).toEqual([
            "ManaShield",
            "Frostbolt",
            null,
            "Fireball",
            null,
        ]);
    });

    it("Equip is disabled for the spell already in this slot", () => {
        renderWithProviders(<Abilities />, { preloadedGame: withSpare() });

        open(1);
        expect(tile("Fireball")).toHaveAttribute("aria-pressed", "true");
        expect(screen.getByRole("button", { name: "Equip" })).toBeDisabled();
    });

    it("marks spells already slotted with their slot number", () => {
        renderWithProviders(<Abilities />, { preloadedGame: withSpare() });

        open(3);
        expect(tile("Barrier")).toHaveTextContent("4");
        expect(tile("Barrier")).toHaveAccessibleName("Barrier, in slot 4");
    });

    it("shows the empty state when no abilities are learned", () => {
        renderWithProviders(<Abilities />, {
            preloadedGame: mage({
                learnedSpells: {},
                abilityLoadout: [null, null, null, null, null],
            }),
        });

        open(1);
        expect(screen.getByText("Read scrolls to learn new abilities.")).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Equip" })).toBeDisabled();
    });

    it("town-only: leaving town with the picker open disables Equip", () => {
        const { store } = renderWithProviders(<Abilities />, { preloadedGame: withSpare() });

        open(3);
        fireEvent.click(tile("Earth Shield"));
        act(() => {
            store.dispatch(setCurrentArea("forest"));
        });

        expect(screen.getByText("Change in town")).toBeInTheDocument();
        const equip = screen.getByRole("button", { name: "Equip" });
        expect(equip).toBeDisabled();
        fireEvent.click(equip);
        expect(store.getState().game.abilityLoadout[2]).toBeNull();
        expect(screen.getByRole("button", { name: "Back" })).toBeEnabled();
    });
});

describe("Abilities passive row", () => {
    // Mage (fire, frost, arcane, earth) with Fireball slotted, not Frostbolt.
    // Slot 5 holds Glacial Spike (Frostbolt legendary): inactive.
    const withPassives = (overrides: Partial<GameState> = {}) =>
        mage({
            abilityLoadout: ["Fireball", null, null, "ManaShield", null],
            learnedPassives: ["KeenEye", "Insight", "Kindling", "Explosive", "GlacialSpike"],
            passiveLoadout: ["KeenEye", "Insight", "Kindling", "Explosive", "GlacialSpike"],
            ...overrides,
        });

    it("fills the row with tier-framed icons", () => {
        renderWithProviders(<Abilities />, { preloadedGame: withPassives() });

        expect(passiveSlot(1)).toHaveAccessibleName("Passive slot 1: Keen Eye");
        expect(passiveSlot(1).querySelector('[data-passive="KeenEye"]')).toHaveAttribute(
            "data-tier",
            "fine"
        );
        expect(passiveSlot(3).querySelector("[data-tier]")).toHaveAttribute("data-tier", "epic");
        const explosive = passiveSlot(4).querySelector('[data-passive="Explosive"]')!;
        expect(explosive.querySelector('[data-icon="icon_0017_fire-ball"]')).not.toBeNull();
        expect(within(passiveSlot(4)).getByTestId("passive-gem")).toBeInTheDocument();
        expect(within(passiveSlot(4)).queryByTestId("slot-inactive")).toBeNull();
    });

    it("marks a legendary whose ability isn't equipped inactive: ! pill and red reason", () => {
        renderWithProviders(<Abilities />, { preloadedGame: withPassives() });

        expect(passiveSlot(5)).toHaveAccessibleName("Passive slot 5: Glacial Spike, inactive");
        expect(passiveSlot(5).className).toMatch(/inactive/);
        expect(within(passiveSlot(5)).getByTestId("slot-inactive")).toHaveTextContent("!");

        fireEvent.click(passiveSlot(5));
        expect(passiveSlot(5)).toHaveAttribute("aria-pressed", "true");
        expect(slot(1)).toHaveAttribute("aria-pressed", "false");
        expect(screen.queryByTestId("ability-card")).not.toBeInTheDocument();
        expect(
            within(passiveCard()).getByRole("heading", { name: "Glacial Spike" })
        ).toBeInTheDocument();
        expect(passiveCard()).toHaveTextContent("Legendary passive · Frost");
        expect(passiveCard()).toHaveTextContent("Requires Frostbolt equipped");
        expect(passiveCard()).toHaveTextContent("Augments Frostbolt");
    });

    it("an off-school epic is inactive with a greyed badge (school lost on respec)", () => {
        renderWithProviders(<Abilities />, {
            preloadedGame: withPassives({
                learnedPassives: ["Radiance"],
                passiveLoadout: ["Radiance", null, null, null, null],
            }),
        });

        fireEvent.click(passiveSlot(1));
        expect(passiveCard()).toHaveTextContent("Needs the Light school");
        expect(within(passiveCard()).getByText("Light")).toHaveAttribute("data-muted", "true");
    });

    it("selecting an active slot again shows the ability card", () => {
        renderWithProviders(<Abilities />, { preloadedGame: withPassives() });

        fireEvent.click(passiveSlot(4));
        expect(passiveCard()).toHaveTextContent("Explosive");
        fireEvent.click(slot(1));
        expect(screen.queryByTestId("passive-card")).not.toBeInTheDocument();
        expect(within(card()).getByRole("heading", { name: "Fireball" })).toBeInTheDocument();
    });

    it("Remove empties the selected passive slot", () => {
        const { store } = renderWithProviders(<Abilities />, { preloadedGame: withPassives() });

        fireEvent.click(passiveSlot(2));
        fireEvent.click(screen.getByRole("button", { name: "Remove" }));
        expect(store.getState().game.passiveLoadout[1]).toBeNull();
        expect(passiveSlot(2)).toHaveAccessibleName("Passive slot 2: empty");
        expect(passiveCard()).toHaveTextContent("Tap a slot to see its passive.");
        expect(screen.getByRole("button", { name: "Choose" })).toBeInTheDocument();
        expect(store.getState().game.abilityLoadout[0]).toBe("Fireball");
    });

    it("in a dungeon: Change in town; Change/Remove refused, the card still works", () => {
        const { store } = renderWithProviders(<Abilities />, {
            preloadedGame: withPassives({ currentArea: "forest" }),
        });

        fireEvent.click(passiveSlot(3));
        expect(screen.getByText("Change in town")).toBeInTheDocument();
        expect(passiveCard()).toHaveTextContent("Kindling");
        const change = screen.getByRole("button", { name: "Change" });
        expect(change).toBeDisabled();
        fireEvent.click(change);
        expect(screen.queryByTestId("passive-picker")).not.toBeInTheDocument();
        const remove = screen.getByRole("button", { name: "Remove" });
        expect(remove).toBeDisabled();
        fireEvent.click(remove);
        expect(store.getState().game.passiveLoadout[2]).toBe("Kindling");
    });
});

describe("Abilities passive picker", () => {
    const learned = [
        "Brawn",
        "Vigor",
        "KeenEye",
        "IronWill",
        "Kindling",
        "InnerBlaze",
        "Explosive",
        "GlacialSpike",
        "TwinFlame",
    ] as const;
    const withLearned = (overrides: Partial<GameState> = {}) =>
        mage({
            abilityLoadout: ["Fireball", null, null, "ManaShield", null],
            learnedPassives: [...learned],
            passiveLoadout: ["KeenEye", null, "Kindling", "Explosive", "GlacialSpike"],
            ...overrides,
        });
    const tile = (name: string) => screen.getByRole("button", { name: new RegExp(`^${name}`) });
    const showAllSwitch = () => screen.getByRole("switch", { name: "Show all" });
    const pickerNames = () =>
        within(screen.getByRole("group", { name: /^Choose for passive slot/ }))
            .getAllByRole("button")
            .map((b) => b.getAttribute("aria-label"));
    const openPassive = (n: number) => {
        fireEvent.click(passiveSlot(n));
        fireEvent.click(screen.getByRole("button", { name: /^(Change|Choose)$/ }));
    };
    const makeStore = (game: Partial<GameState>) => {
        const base = gameReducer(undefined, { type: "@@INIT" });
        return configureStore({
            reducer: { game: gameReducer, runtime: runtimeReducer },
            preloadedState: { game: { ...base, ...game } },
        });
    };

    it("opens 'Choose for passive slot N', sorted legendary → common then name; Back returns", () => {
        renderWithProviders(<Abilities />, { preloadedGame: withLearned() });

        openPassive(2);
        expect(screen.getByText(/^Choose for passive slot 2/)).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: /^Passive slot/ })).not.toBeInTheDocument();
        const names = within(screen.getByRole("group", { name: /^Choose for passive slot/ }))
            .getAllByRole("button")
            .map((b) => b.getAttribute("aria-label"));
        expect(names).toEqual([
            "Explosive, in slot 4",
            "Glacial Spike, in slot 5, inactive",
            "Twin Flame",
            "Inner Blaze",
            "Kindling, in slot 3",
            "Iron Will",
            "Keen Eye, in slot 1",
            "Brawn",
            "Vigor",
        ]);
        expect(passiveCard()).toHaveTextContent("Tap a passive to see it.");
        expect(screen.getByRole("button", { name: "Equip" })).toBeDisabled();

        fireEvent.click(screen.getByRole("button", { name: "Back" }));
        expect(screen.queryByTestId("passive-picker")).not.toBeInTheDocument();
        expect(passiveSlot(2)).toHaveAttribute("aria-pressed", "true");
    });

    it("shows the slot badge and the detail card to the right; Equip fills the slot", () => {
        const { store } = renderWithProviders(<Abilities />, { preloadedGame: withLearned() });

        openPassive(2);
        expect(tile("Explosive")).toHaveTextContent("4");
        fireEvent.click(tile("Iron Will"));
        expect(tile("Iron Will")).toHaveAttribute("aria-pressed", "true");
        expect(passiveCard()).toHaveTextContent("Rare passive");
        expect(passiveCard()).not.toHaveTextContent("Equipped in slot");
        fireEvent.click(screen.getByRole("button", { name: "Equip" }));

        expect(store.getState().game.passiveLoadout[1]).toBe("IronWill");
        expect(screen.queryByTestId("passive-picker")).not.toBeInTheDocument();
        expect(passiveSlot(2)).toHaveAccessibleName("Passive slot 2: Iron Will");
    });

    it("Swap trades places with the passive's other slot", () => {
        const { store } = renderWithProviders(<Abilities />, { preloadedGame: withLearned() });

        openPassive(1);
        // The slot's current passive is preselected; Equip is off for it.
        expect(tile("Keen Eye")).toHaveAttribute("aria-pressed", "true");
        expect(screen.getByRole("button", { name: "Equip" })).toBeDisabled();
        fireEvent.click(tile("Kindling"));
        expect(passiveCard()).toHaveTextContent("Equipped in slot 3");
        fireEvent.click(screen.getByRole("button", { name: "Swap" }));

        expect(store.getState().game.passiveLoadout).toEqual([
            "Kindling",
            null,
            "KeenEye",
            "Explosive",
            "GlacialSpike",
        ]);
    });

    it("an inactive legendary can still be equipped and shows its reason", () => {
        const store = makeStore(withLearned({ passiveLoadout: [null, null, null, null, null] }));
        renderWithProviders(<Abilities />, { store: store as never });

        openPassive(1);
        fireEvent.click(showAllSwitch());
        expect(within(tile("Glacial Spike")).getByTestId("slot-inactive")).toBeInTheDocument();
        fireEvent.click(tile("Glacial Spike"));
        expect(passiveCard()).toHaveTextContent("Requires Frostbolt equipped");
        fireEvent.click(screen.getByRole("button", { name: "Equip" }));
        expect(store.getState().game.passiveLoadout[0]).toBe("GlacialSpike");
    });

    it("New pill: shown for passives learned this session until first tapped", () => {
        const store = makeStore(withLearned());
        store.dispatch(markPassivesNew(["TwinFlame", "Vigor"]));
        renderWithProviders(<Abilities />, { store: store as never });

        openPassive(2);
        expect(within(tile("Twin Flame")).getByTestId("slot-new")).toHaveTextContent("New");
        expect(tile("Twin Flame")).toHaveAccessibleName("Twin Flame, new");
        expect(within(tile("Vigor")).getByTestId("slot-new")).toBeInTheDocument();
        expect(within(tile("Brawn")).queryByTestId("slot-new")).toBeNull();

        fireEvent.click(tile("Twin Flame"));
        expect(within(tile("Twin Flame")).queryByTestId("slot-new")).toBeNull();
        expect(store.getState().runtime.newPassives).toEqual(["Vigor"]);
        // Still new after going back and reopening.
        fireEvent.click(screen.getByRole("button", { name: "Back" }));
        openPassive(2);
        expect(within(tile("Vigor")).getByTestId("slot-new")).toBeInTheDocument();
        expect(within(tile("Twin Flame")).queryByTestId("slot-new")).toBeNull();
    });

    it("lists learned in-school passives; Show all adds unlearned in-school ones, never off-school", () => {
        const store = makeStore(
            withLearned({
                // Glacial Spike's ability (Frostbolt) isn't equipped; it is
                // still listed. Radiance is light, off-school for a Mage.
                learnedPassives: [...learned, "Radiance"],
                passiveLoadout: ["KeenEye", null, null, null, null],
            })
        );
        renderWithProviders(<Abilities />, { store: store as never });

        openPassive(2);
        expect(showAllSwitch()).toHaveAttribute("aria-checked", "false");
        expect(pickerNames()).toContain("Glacial Spike, inactive");
        expect(pickerNames()).toHaveLength(learned.length);
        expect(pickerNames().some((n) => n?.startsWith("Radiance"))).toBe(false);
        expect(pickerNames().some((n) => n?.includes("not learned"))).toBe(false);
        expect(screen.getByText(/^Choose for passive slot 2 · 9 of \d+$/)).toBeInTheDocument();

        fireEvent.click(showAllSwitch());
        expect(showAllSwitch()).toHaveAttribute("aria-checked", "true");
        expect(pickerNames()).toContain("Glacial Spike, inactive");
        // Fire's unlearned common, greyed.
        expect(pickerNames().some((n) => n?.includes("not learned"))).toBe(true);
        expect(pickerNames().some((n) => n?.startsWith("Radiance"))).toBe(false);
        expect(screen.getByText("Choose for passive slot 2")).toBeInTheDocument();

        // Session-only, kept across picker visits.
        fireEvent.click(screen.getByRole("button", { name: "Back" }));
        openPassive(2);
        expect(showAllSwitch()).toHaveAttribute("aria-checked", "true");
        expect(store.getState().runtime.passiveShowAll).toBe(true);
    });

    it("an unlearned passive previews but can't be equipped", () => {
        const store = makeStore(withLearned({ passiveLoadout: [null, null, null, null, null] }));
        renderWithProviders(<Abilities />, { store: store as never });

        openPassive(1);
        fireEvent.click(showAllSwitch());
        const name = pickerNames().find((n) => n?.includes("not learned"))!;
        const tileEl = screen.getByRole("button", { name });
        expect(tileEl).toHaveAttribute("aria-disabled", "true");
        fireEvent.click(tileEl);
        expect(passiveCard()).toHaveTextContent("Not learned. Read its scroll to learn it.");
        const equip = screen.getByRole("button", { name: "Equip" });
        expect(equip).toBeDisabled();
        fireEvent.click(equip);
        expect(store.getState().game.passiveLoadout[0]).toBeNull();
    });

    it("still lists an equipped off-school passive", () => {
        renderWithProviders(<Abilities />, {
            preloadedGame: withLearned({
                learnedPassives: ["Radiance", "Brawn"],
                passiveLoadout: ["Radiance", null, null, null, null],
            }),
        });

        openPassive(2);
        expect(pickerNames()).toEqual(["Radiance, in slot 1, inactive", "Brawn"]);
    });

    it("turning Show all off clears the card if it hides the previewed passive", () => {
        const store = makeStore(withLearned({ passiveLoadout: [null, null, null, null, null] }));
        renderWithProviders(<Abilities />, { store: store as never });

        openPassive(1);
        fireEvent.click(showAllSwitch());
        const name = pickerNames().find((n) => n?.includes("not learned"))!;
        fireEvent.click(screen.getByRole("button", { name }));
        expect(passiveCard()).toHaveTextContent("Not learned");
        fireEvent.click(showAllSwitch());
        expect(passiveCard()).toHaveTextContent("Tap a passive to see it.");
        expect(screen.getByRole("button", { name: "Equip" })).toBeDisabled();
    });

    it("shows the empty state when no passives are learned", () => {
        renderWithProviders(<Abilities />, {
            preloadedGame: mage({
                learnedPassives: [],
                passiveLoadout: [null, null, null, null, null],
            }),
        });

        openPassive(1);
        expect(screen.getByText("Read passive scrolls to learn passives.")).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Equip" })).toBeDisabled();
    });

    it("town-only: leaving town with the picker open refuses Equip", () => {
        const { store } = renderWithProviders(<Abilities />, { preloadedGame: withLearned() });

        openPassive(2);
        fireEvent.click(tile("Brawn"));
        act(() => {
            store.dispatch(setCurrentArea("forest"));
        });

        expect(screen.getByText("Change in town")).toBeInTheDocument();
        const equip = screen.getByRole("button", { name: "Equip" });
        expect(equip).toBeDisabled();
        fireEvent.click(equip);
        expect(store.getState().game.passiveLoadout[1]).toBeNull();
        expect(screen.getByRole("button", { name: "Back" })).toBeEnabled();
    });
});
