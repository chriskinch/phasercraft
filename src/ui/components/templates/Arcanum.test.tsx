// @vitest-environment jsdom
import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { act, fireEvent, screen, within } from "@testing-library/react";
import { renderWithProviders } from "@ui/test-utils/renderWithProviders";
import store from "@store";
import { componentTotal, loadGame, setArcanumTab } from "@store/gameReducer";
import Arcanum from "@components/Arcanum";
import type { GameState } from "@store/gameReducer";
import { PASSIVE_DISPEL_RETURN, SCROLL_DISPEL_COST, SPELL_DEFS, SPELL_RECIPES } from "@/types/game";
import type { ComponentType } from "@/types/game";
import { passiveDispelYieldText } from "@/lib/passiveText";

// Render tooltip cards inline so their hint and school badge can be read.
vi.mock("react-tooltip", () => ({
    Tooltip: ({ children }: { children: React.ReactNode }) => <div role="tooltip">{children}</div>,
}));

// Seeds the singleton store (as Equipment.test) so the grid and the Merge
// button read the same state; restored after each test.
const initialGame: GameState = JSON.parse(JSON.stringify(store.getState().game));

function open(partial: Partial<GameState>) {
    store.dispatch(
        loadGame({ ...initialGame, character: "Mage", currentArea: "town", ...partial })
    );
    renderWithProviders(<Arcanum />, { store });
}

const originalSchool = SPELL_DEFS.Fireball.school;

afterEach(() => {
    SPELL_DEFS.Fireball.school = originalSchool;
    store.dispatch(loadGame(initialGame));
});

describe("Arcanum", () => {
    it("lists held scrolls with Merge disabled until a pick", () => {
        open({ scrolls: { Fireball: { 1: 3 }, Whirlwind: { 2: 1 } } });
        expect(screen.getByRole("button", { name: "Fireball Scroll L1 ×3" })).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Whirlwind Scroll L2 ×1" })).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Merge" })).toBeDisabled();
    });

    it("merges 3 into 1 of the next level and shows a toast", () => {
        open({ scrolls: { Fireball: { 1: 4 } } });
        fireEvent.click(screen.getByRole("button", { name: "Fireball Scroll L1 ×4" }));
        fireEvent.click(screen.getByRole("button", { name: "Merge" }));

        expect(store.getState().game.scrolls).toEqual({ Fireball: { 1: 1, 2: 1 } });
        expect(screen.getByText("Merged 3 Fireball L1 → L2")).toBeInTheDocument();
        // 1 left at L1: the still-selected stack can't merge again.
        expect(screen.getByRole("button", { name: "Merge" })).toBeDisabled();
    });

    it("merges off-class scrolls", () => {
        open({ scrolls: { Whirlwind: { 2: 3 } } });
        fireEvent.click(screen.getByRole("button", { name: "Whirlwind Scroll L2 ×3" }));
        fireEvent.click(screen.getByRole("button", { name: "Merge" }));
        expect(store.getState().game.scrolls).toEqual({ Whirlwind: { 3: 1 } });
    });

    it("keeps Merge disabled below 3 and at max level", () => {
        open({ scrolls: { Fireball: { 1: 2, 3: 3 } } });
        fireEvent.click(screen.getByRole("button", { name: "Fireball Scroll L1 ×2" }));
        expect(screen.getByRole("button", { name: "Merge" })).toBeDisabled();
        fireEvent.click(screen.getByRole("button", { name: "Fireball Scroll L3 ×3" }));
        expect(screen.getByRole("button", { name: "Merge" })).toBeDisabled();
    });

    it("shows an empty state with no scrolls", () => {
        open({ scrolls: {} });
        expect(screen.getByText("No scrolls yet. Find them in dungeons.")).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Merge" })).toBeDisabled();
    });

    it("Trade consumes the scroll and learns its recipe", () => {
        open({ scrolls: { Whirlwind: { 2: 1 } }, spellRecipes: [] });
        fireEvent.click(screen.getByRole("button", { name: "Whirlwind Scroll L2 ×1" }));
        expect(screen.getByTestId("arcanum-hints")).toHaveTextContent(
            "Trade: Trade to learn the Whirlwind recipe."
        );
        expect(screen.getByRole("button", { name: "Dispel" })).toBeDisabled();
        fireEvent.click(screen.getByRole("button", { name: "Trade" }));

        expect(store.getState().game.spellRecipes).toEqual(["Whirlwind"]);
        expect(store.getState().game.scrolls).toEqual({});
        expect(screen.getByText("Learnt the Whirlwind recipe")).toBeInTheDocument();
    });

    it("keeps combo scrolls visible and explains the disabled Trade until ascension", () => {
        SPELL_DEFS.Fireball.school = "flare";
        open({ ascension: null, scrolls: { Fireball: { 1: 1 } }, spellRecipes: [] });
        fireEvent.click(screen.getByRole("button", { name: "Fireball Scroll L1 ×1" }));
        expect(screen.getByTestId("arcanum-hints")).toHaveTextContent(
            "Trade: Ascend to trade combo-school recipes."
        );
        expect(screen.getByRole("button", { name: "Trade" })).toBeDisabled();
        const before = store.getState().game;
        fireEvent.click(screen.getByRole("button", { name: "Trade" }));
        expect(store.getState().game).toEqual(before);
        act(() => {
            store.dispatch(
                loadGame({ ...before, ascension: { class: "warlock", second: "Occultist" } })
            );
        });
        expect(screen.getByRole("button", { name: "Trade" })).toBeEnabled();
        fireEvent.click(screen.getByRole("button", { name: "Trade" }));
        expect(store.getState().game.spellRecipes).toEqual(["Fireball"]);
    });

    it("disables Trade once the recipe is known and Dispel pays the fee", () => {
        open({
            scrolls: { Fireball: { 2: 1 } },
            spellRecipes: ["Fireball"],
            coins: SCROLL_DISPEL_COST,
            components: [],
            specials: {},
        });
        fireEvent.click(screen.getByRole("button", { name: "Fireball Scroll L2 ×1" }));
        expect(screen.getByRole("button", { name: "Trade" })).toBeDisabled();
        fireEvent.click(screen.getByRole("button", { name: "Dispel" }));

        const game = store.getState().game;
        expect(game.coins).toBe(0);
        expect(game.scrolls).toEqual({});
        expect(game.specials).toEqual({ [SPELL_RECIPES.Fireball.special]: 3 });
    });

    describe("passive scrolls (#896)", () => {
        const passiveScrolls = { Radiance: 2, Brawn: 1, Explosive: 1 };

        it("lists them after the spell scrolls, legendary → common", () => {
            open({ scrolls: { Fireball: { 1: 1 } }, passiveScrolls });
            const tiles = within(screen.getByTestId("scrolls-grid")).getAllByRole("button");
            expect(tiles.map((t) => t.getAttribute("aria-label"))).toEqual([
                "Fireball Scroll L1 ×1",
                "Explosive Scroll ×1, new",
                "Radiance Scroll ×2",
                "Brawn Scroll ×1, new",
            ]);
        });

        it("shows the grid with only passive scrolls held", () => {
            open({ scrolls: {}, passiveScrolls: { Brawn: 1 } });
            expect(screen.queryByText(/No scrolls yet/)).not.toBeInTheDocument();
            expect(
                screen.getByRole("button", { name: "Brawn Scroll ×1, new" })
            ).toBeInTheDocument();
        });

        it("hints Dispel in the tooltip and greys an off-school badge", () => {
            open({ scrolls: {}, passiveScrolls });
            const tip = screen
                .getAllByTestId("passive-scroll-card")
                .find((card) => within(card).queryByText("Radiance Scroll"))!;
            expect(within(tip).getByTestId("scroll-hint")).toHaveTextContent(
                "Passives don't merge. Dispel it for parts and a special."
            );
            // A Mage lacks Light: the epic's school badge is muted.
            expect(within(tip).getByText("Light")).toHaveAttribute("data-muted", "true");
        });

        it("disables Merge and Trade, and states the tier's dispel returns", () => {
            open({ scrolls: {}, passiveScrolls, coins: SCROLL_DISPEL_COST });
            fireEvent.click(screen.getByRole("button", { name: "Radiance Scroll ×2" }));
            expect(screen.getByRole("button", { name: "Merge" })).toBeDisabled();
            expect(screen.getByRole("button", { name: "Trade" })).toBeDisabled();
            expect(screen.getByRole("button", { name: "Dispel" })).toBeEnabled();
            const hints = screen.getByTestId("arcanum-hints");
            expect(hints).toHaveTextContent("Trade: Passives have no recipe.");
            expect(hints).toHaveTextContent(
                `Dispel: Returns ${passiveDispelYieldText("Radiance")} for ${SCROLL_DISPEL_COST} coins.`
            );
        });

        it("dispels one scroll for the fee and names what it gave", () => {
            open({
                scrolls: {},
                passiveScrolls,
                coins: SCROLL_DISPEL_COST,
                components: [],
                specials: {},
            });
            fireEvent.click(screen.getByRole("button", { name: "Radiance Scroll ×2" }));
            fireEvent.click(screen.getByRole("button", { name: "Dispel" }));

            const game = store.getState().game;
            expect(game.coins).toBe(0);
            expect(game.passiveScrolls).toEqual({ Radiance: 1, Brawn: 1, Explosive: 1 });
            const { materials, specials } = PASSIVE_DISPEL_RETURN.epic;
            for (const [type, count] of Object.entries(materials) as [ComponentType, number][]) {
                expect(componentTotal(game.components, type)).toBe(count);
            }
            const [special] = Object.keys(game.specials);
            expect(game.specials).toEqual({ [special!]: specials });
            expect(
                screen.getByText(`Got ${passiveDispelYieldText("Radiance", [special!])}`)
            ).toBeInTheDocument();
            // Out of coins now: the still-selected scroll can't be dispelled again.
            expect(screen.getByRole("button", { name: "Dispel" })).toBeDisabled();
            expect(screen.getByTestId("arcanum-hints")).toHaveTextContent(
                `Dispel: Need ${SCROLL_DISPEL_COST} more coins (fee ${SCROLL_DISPEL_COST}).`
            );
        });

        it("keeps Dispel disabled when short of the fee", () => {
            open({ scrolls: {}, passiveScrolls: { Brawn: 1 }, coins: SCROLL_DISPEL_COST - 1 });
            fireEvent.click(screen.getByRole("button", { name: "Brawn Scroll ×1, new" }));
            expect(screen.getByRole("button", { name: "Dispel" })).toBeDisabled();
            const before = store.getState().game;
            fireEvent.click(screen.getByRole("button", { name: "Dispel" }));
            expect(store.getState().game).toEqual(before);
        });
    });

    it("shows the Craft view on the Craft tab", () => {
        open({ spellRecipes: [] });
        act(() => {
            store.dispatch(setArcanumTab("craft"));
        });
        expect(screen.getByTestId("spell-forge")).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Merge" })).not.toBeInTheDocument();
    });
});
