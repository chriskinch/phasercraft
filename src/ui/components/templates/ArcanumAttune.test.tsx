import { describe, it, expect, afterEach, vi } from "vitest";
import { act, fireEvent, screen, within } from "@testing-library/react";
import { renderWithProviders } from "@ui/test-utils/renderWithProviders";
import store from "@store";
import { loadGame, setArcanumTab } from "@store/gameReducer";
import Arcanum from "@components/Arcanum";
import ArcanumAttune from "@components/ArcanumAttune";
import type { GameState } from "@store/gameReducer";
import { PASSIVE_ATTUNE_COST, PASSIVE_DEFS } from "@/types/game";
import { schoolLegendaries } from "@/lib/passiveAttune";

// Seeds the singleton store (as ArcanumCraft.test); restored after each test.
const initialGame: GameState = JSON.parse(JSON.stringify(store.getState().game));
const FIRE = schoolLegendaries("fire");

function open(partial: Partial<GameState>) {
    store.dispatch(
        loadGame({
            ...initialGame,
            character: "Mage",
            currentArea: "town",
            coins: 999,
            passiveScrolls: { Kindling: 2, Hunger: 1, Brawn: 1, Explosive: 1 },
            specials: { "ember-core": 2, "frost-shard": 1, "soul-prism": 5 },
            ...partial,
        })
    );
    renderWithProviders(<ArcanumAttune />, { store });
}

function slot(name: RegExp) {
    fireEvent.click(screen.getByTestId("attune-epic-card"));
    fireEvent.click(screen.getByRole("option", { name }));
    fireEvent.click(screen.getByRole("button", { name: "Use scroll" }));
}

const attuneButton = () => screen.getByRole("button", { name: /attune · \d+ coins$/i });
const specialNames = () =>
    screen.getAllByTestId("attune-special-slot").map((s) => s.textContent?.replace(/Tap.*/, ""));

afterEach(() => {
    vi.restoreAllMocks();
    store.dispatch(loadGame(initialGame));
});

describe("ArcanumAttune", () => {
    it("picker lists held epic scrolls only, on-school first, with their target school", () => {
        open({});
        fireEvent.click(screen.getByTestId("attune-epic-card"));
        const list = within(screen.getByRole("listbox", { name: "Epic passive scrolls" }));
        expect(list.getAllByRole("option").map((o) => o.textContent)).toEqual([
            "Kindling ×2Ready · Fire legendary",
            "Hunger ×1Ready · Dark legendary",
        ]);
    });

    it("previews an epic with the shared passive text and the attune cost", () => {
        open({});
        fireEvent.click(screen.getByTestId("attune-epic-card"));
        fireEvent.click(screen.getByRole("option", { name: /Kindling/ }));
        const detail = screen.getByTestId("attune-picker-detail");
        expect(detail).toHaveTextContent("Kindling");
        expect(detail).toHaveTextContent("Epic passive · Fire");
        expect(detail).toHaveTextContent("+10% Magic power");
        expect(detail).toHaveTextContent(PASSIVE_DEFS.Kindling.effect);
        expect(detail).toHaveTextContent(
            `Attune: any 3 specials + ${PASSIVE_ATTUNE_COST.coins} coins → a random Fire legendary.`
        );
    });

    it("shows an empty picker without epic scrolls", () => {
        open({ passiveScrolls: { Brawn: 1 } });
        fireEvent.click(screen.getByTestId("attune-epic-card"));
        expect(screen.getByText("No epic passive scrolls. Find them in dungeons.")).toBeVisible();
        expect(screen.getByRole("button", { name: "Use scroll" })).toBeDisabled();
    });

    it("fills the special slots from what is held and lists the school's legendaries", () => {
        open({ learnedPassives: [FIRE[0]!] });
        expect(screen.getByRole("button", { name: "Choose a scroll" })).toBeDisabled();
        slot(/Kindling/);
        expect(specialNames()).toEqual(["Ember Core", "Ember Core", "Frost Shard"]);
        expect(screen.getByTestId("attune-coin-slot")).toHaveTextContent(
            `${PASSIVE_ATTUNE_COST.coins}999/${PASSIVE_ATTUNE_COST.coins}`
        );
        const result = screen.getByTestId("attune-result");
        expect(result).toHaveTextContent("Random Fire legendary");
        expect(result).toHaveTextContent(`unlearned first (${FIRE.length - 1} left)`);
        const rows = within(screen.getByTestId("attune-outcomes")).getAllByRole("listitem");
        expect(rows).toHaveLength(FIRE.length);
        expect(rows[0]).toHaveTextContent(`${PASSIVE_DEFS[FIRE[0]!].name}known`);
        expect(attuneButton()).toBeEnabled();
    });

    it("changes a special on tap", () => {
        open({ specials: { "ember-core": 3, "troll-heart": 1 } });
        slot(/Kindling/);
        expect(specialNames()).toEqual(["Ember Core", "Ember Core", "Ember Core"]);
        fireEvent.click(screen.getAllByTestId("attune-special-slot")[1]!);
        expect(specialNames()).toEqual(["Ember Core", "Troll Heart", "Ember Core"]);
    });

    it("attunes: consumes the inputs, adds the legendary and toasts it", () => {
        vi.spyOn(Math, "random").mockReturnValue(0);
        open({});
        slot(/Kindling/);
        fireEvent.click(attuneButton());

        const game = store.getState().game;
        expect(game.coins).toBe(999 - PASSIVE_ATTUNE_COST.coins);
        expect(game.specials).toEqual({ "soul-prism": 5 });
        const legendary = FIRE[0]!;
        expect(game.passiveScrolls.Kindling).toBe(1);
        expect(game.passiveScrolls[legendary]).toBe(legendary === "Explosive" ? 2 : 1); // Explosive was held
        expect(
            screen.getByText(`Attuned Kindling → ${PASSIVE_DEFS[FIRE[0]!].name} Scroll`)
        ).toBeInTheDocument();
        // Out of specials: the slots empty and the button disables.
        expect(specialNames()).toEqual([
            "+SpecialNone left",
            "+SpecialNone left",
            "+SpecialNone left",
        ]);
        expect(attuneButton()).toBeDisabled();
        expect(screen.getByTestId("attune-shortfall")).toHaveTextContent("Need 3 more specials.");
    });

    it("attunes an off-school epic but disables when short on coins", () => {
        open({ coins: 100 });
        slot(/Hunger/);
        expect(screen.getByTestId("attune-result")).toHaveTextContent("Random Dark legendary");
        expect(attuneButton()).toBeDisabled();
        expect(attuneButton()).toHaveTextContent("Can't attune");
        expect(screen.getByTestId("attune-shortfall")).toHaveTextContent(
            `Need ${PASSIVE_ATTUNE_COST.coins - 100} more coins.`
        );
    });

    it("is the Arcanum's Attune tab", () => {
        store.dispatch(loadGame({ ...initialGame, character: "Mage", currentArea: "town" }));
        renderWithProviders(<Arcanum />, { store });
        act(() => {
            store.dispatch(setArcanumTab("attune"));
        });
        expect(screen.getByTestId("attune-forge")).toBeInTheDocument();
    });
});
