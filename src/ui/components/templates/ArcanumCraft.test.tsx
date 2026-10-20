import { describe, it, expect, afterEach } from "vitest";
import { act, fireEvent, screen, within } from "@testing-library/react";
import { renderWithProviders } from "@ui/test-utils/renderWithProviders";
import store from "@store";
import { loadGame } from "@store/gameReducer";
import ArcanumCraft from "@components/ArcanumCraft";
import type { GameState } from "@store/gameReducer";
import { SPECIAL_RECIPES, SPELL_DEFS, SPELL_RECIPES, specialById } from "@/types/game";

// Seeds the singleton store (as Arcanum.test); restored after each test.
const initialGame: GameState = JSON.parse(JSON.stringify(store.getState().game));
const fireball = SPELL_RECIPES.Fireball;

const stocked = () =>
    Object.entries(fireball.materials).map(([type, n]) => ({
        id: type,
        type: type as "cloth",
        quantity: n,
    }));

function open(partial: Partial<GameState>) {
    store.dispatch(
        loadGame({ ...initialGame, character: "Mage", currentArea: "town", ...partial })
    );
    renderWithProviders(<ArcanumCraft />, { store });
}

function slotFireball() {
    fireEvent.click(screen.getByTestId("spell-recipe-card"));
    fireEvent.click(screen.getByRole("option", { name: /Fireball/ }));
    fireEvent.click(screen.getByRole("button", { name: "Use recipe" }));
}

const originalSchool = SPELL_DEFS.Fireball.school;

afterEach(() => {
    SPELL_DEFS.Fireball.school = originalSchool;
    store.dispatch(loadGame(initialGame));
});

describe("ArcanumCraft", () => {
    it("picker lists the Soul Prism first, then only learnt recipes", () => {
        open({ spellRecipes: ["Fireball", "Heal"] });
        fireEvent.click(screen.getByTestId("spell-recipe-card"));
        const list = within(screen.getByRole("listbox", { name: "Your spell recipes" }));
        expect(list.getAllByRole("option").map((o) => o.textContent)).toEqual([
            expect.stringContaining("Soul Prism"),
            expect.stringContaining("Fireball"),
            expect.stringContaining("Heal"),
        ]);
    });

    it("shows an empty picker before any recipe is learnt", () => {
        open({ spellRecipes: [] });
        fireEvent.click(screen.getByTestId("spell-recipe-card"));
        expect(screen.getByText(/No recipes yet/)).toBeInTheDocument();
        // The Soul Prism needs no recipe, so it is always offered.
        expect(screen.getByRole("option", { name: /Soul Prism/ })).toBeInTheDocument();
    });

    it("requires the recipe's special item", () => {
        open({
            spellRecipes: ["Fireball"],
            components: stocked(),
            specials: {},
            coins: fireball.coins,
        });
        slotFireball();
        const special = within(screen.getByTestId("spell-special-slot"));
        expect(special.getByText(specialById(fireball.special)!.name)).toBeInTheDocument();
        expect(special.getByText("0/1")).toBeInTheDocument();
        expect(screen.getByRole("button", { name: /Can't craft/ })).toBeDisabled();
        expect(screen.getByTestId("spell-shortfall")).toHaveTextContent(
            `1 ${specialById(fireball.special)!.name}`
        );
    });

    it("crafts an L1 scroll and spends the inputs", () => {
        open({
            spellRecipes: ["Fireball"],
            components: stocked(),
            specials: { [fireball.special]: 1 },
            coins: fireball.coins,
            scrolls: {},
        });
        slotFireball();
        fireEvent.click(screen.getByRole("button", { name: `Craft · ${fireball.coins} coins` }));

        const game = store.getState().game;
        expect(game.scrolls).toEqual({ Fireball: { 1: 1 } });
        expect(game.components).toEqual([]);
        expect(game.specials).toEqual({});
        expect(game.coins).toBe(0);
        expect(screen.getByText("Crafted 1 Fireball L1")).toBeInTheDocument();
        expect(screen.getByRole("button", { name: /Can't craft/ })).toBeDisabled();
    });

    it("keeps a combo recipe and badge visible, explaining the gate in picker and forge", () => {
        SPELL_DEFS.Fireball.school = "flare";
        open({
            ascension: null,
            spellRecipes: ["Fireball"],
            components: stocked(),
            specials: { [fireball.special]: 1 },
            coins: fireball.coins,
            scrolls: {},
        });
        fireEvent.click(screen.getByTestId("spell-recipe-card"));
        const option = screen.getByRole("option", { name: /Fireball/ });
        expect(option).toHaveTextContent("Ascend to craft combo-school recipes.");
        fireEvent.click(option);
        expect(screen.getByTestId("spell-picker-detail")).toHaveTextContent("Flare");
        fireEvent.click(screen.getByRole("button", { name: "Use recipe" }));
        expect(screen.getByTestId("spell-shortfall")).toHaveTextContent(
            "Ascend to craft combo-school recipes."
        );
        const button = screen.getByRole("button", { name: /Can't craft/ });
        expect(button).toBeDisabled();
        const before = store.getState().game;
        fireEvent.click(button);
        expect(store.getState().game).toEqual(before);
        act(() => {
            store.dispatch(
                loadGame({ ...before, ascension: { class: "warlock", second: "Occultist" } })
            );
        });
        fireEvent.click(screen.getByRole("button", { name: `Craft · ${fireball.coins} coins` }));
        expect(store.getState().game.scrolls).toEqual({ Fireball: { 1: 1 } });
        expect(store.getState().game.coins).toBe(0);
    });

    it("shows the craft toast in the result card, clear of the recipe card's controls", () => {
        open({
            spellRecipes: ["Fireball"],
            components: stocked(),
            specials: { [fireball.special]: 1 },
            coins: fireball.coins,
            scrolls: {},
        });
        slotFireball();
        fireEvent.click(screen.getByRole("button", { name: `Craft · ${fireball.coins} coins` }));

        const toast = screen.getByRole("status");
        expect(toast).toHaveTextContent("Crafted 1 Fireball L1");
        expect(screen.getByTestId("spell-will-craft")).toContainElement(toast);
        expect(screen.getByTestId("spell-recipe-card").parentElement).not.toContainElement(toast);
    });

    describe("Soul Prism", () => {
        const prism = SPECIAL_RECIPES["soul-prism"];

        function slotPrism() {
            fireEvent.click(screen.getByTestId("spell-recipe-card"));
            fireEvent.click(screen.getByRole("option", { name: /Soul Prism/ }));
            fireEvent.click(screen.getByRole("button", { name: "Use recipe" }));
        }

        it("fills the forge line with its specials and shows the shortfall", () => {
            open({ spellRecipes: [], specials: { "ember-core": 5 }, coins: 0 });
            slotPrism();
            const slots = within(screen.getByTestId("spell-component-slots"));
            expect(slots.getByText("Ember Core")).toBeInTheDocument();
            expect(slots.getByText("5/5")).toBeInTheDocument();
            expect(slots.getAllByText("0/5")).toHaveLength(2);
            expect(screen.queryByTestId("spell-special-slot")).toBeNull();
            expect(screen.getByRole("button", { name: /Can't craft · 200 coins/ })).toBeDisabled();
            expect(screen.getByTestId("spell-shortfall")).toHaveTextContent(
                "Need 5 more Frost Shard, 5 more Void Pearl, 200 more coins."
            );
        });

        it("crafts 1 Soul Prism and spends the inputs", () => {
            open({ spellRecipes: [], specials: { ...prism.specials }, coins: prism.coins });
            slotPrism();
            fireEvent.click(screen.getByRole("button", { name: `Craft · ${prism.coins} coins` }));

            const game = store.getState().game;
            expect(game.specials).toEqual({ "soul-prism": 1 });
            expect(game.coins).toBe(0);
            expect(screen.getByText("Crafted 1 Soul Prism")).toBeInTheDocument();
        });
    });
});
