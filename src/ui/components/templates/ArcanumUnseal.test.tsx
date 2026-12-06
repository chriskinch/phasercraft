// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from "vitest";
import { fireEvent, screen, within } from "@testing-library/react";
import { renderWithProviders } from "@ui/test-utils/renderWithProviders";
import store from "@store";
import { loadGame, setArcanumTab } from "@store/gameReducer";
import Arcanum from "@components/Arcanum";
import type { GameState } from "@store/gameReducer";

// Fixed offer rolls: the first three spells of the pool in draw order.
vi.mock("@/lib/sealedScrolls", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/lib/sealedScrolls")>();
    return { ...actual, sealOffer: actual.offerPool };
});

const initialGame: GameState = JSON.parse(JSON.stringify(store.getState().game));

function open(partial: Partial<GameState>) {
    store.dispatch(
        loadGame({ ...initialGame, character: "Mage", currentArea: "town", ...partial })
    );
    store.dispatch(setArcanumTab("unseal"));
    renderWithProviders(<Arcanum />, { store });
}

afterEach(() => {
    store.dispatch(loadGame(initialGame));
});

const offerCards = () => within(screen.getByTestId("seal-offer")).getAllByRole("radio");

describe("Arcanum → Unseal", () => {
    it("says so when no seals are held", () => {
        open({});
        expect(screen.getByText("No sealed scrolls. Find them in dungeons.")).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Unseal" })).toBeDisabled();
    });

    it("lists held seals by school, the character's schools first", () => {
        // Mage: fire, frost, arcane, earth.
        open({ sealedScrolls: { light: 1, dark: 2, earth: 1 } });
        const seals = within(screen.getByRole("region", { name: "Sealed scrolls" }))
            .getAllByRole("button")
            .map((b) => b.getAttribute("aria-label"));
        expect(seals).toEqual([
            "Sealed Earth Scroll ×1",
            "Sealed Light Scroll ×1",
            "Sealed Dark Scroll ×2",
        ]);
        // Nothing rolled until a seal is opened.
        expect(store.getState().game.sealOffers).toEqual({});
    });

    it("rolls and saves an offer the first time a seal is opened", () => {
        open({ sealedScrolls: { light: 1 } });
        fireEvent.click(screen.getByRole("button", { name: "Sealed Light Scroll ×1" }));

        expect(store.getState().game.sealOffers).toEqual({ light: ["Faith", "Heal", "Smite"] });
        expect(offerCards().map((c) => c.getAttribute("aria-label"))).toEqual([
            "Faith",
            "Heal",
            "Radiant Strike",
        ]);
        expect(screen.getAllByTestId("ability-card")).toHaveLength(3);
        // Off-class for a Mage: the usual reading hint, in red.
        expect(screen.getAllByTestId("unseal-hint")[0]).toHaveTextContent(
            "Needs the Light school."
        );
        expect(screen.getByRole("button", { name: "Unseal" })).toBeDisabled();
    });

    it("shows a saved offer as it is, without rerolling", () => {
        open({ sealedScrolls: { light: 1 }, sealOffers: { light: ["Smite", "Heal", "Faith"] } });
        fireEvent.click(screen.getByRole("button", { name: "Sealed Light Scroll ×1" }));
        expect(store.getState().game.sealOffers.light).toEqual(["Smite", "Heal", "Faith"]);
        expect(offerCards().map((c) => c.getAttribute("aria-label"))).toEqual([
            "Radiant Strike",
            "Heal",
            "Faith",
        ]);
    });

    it("unseals the picked card into an L1 scroll", () => {
        open({ sealedScrolls: { earth: 2 }, learnedSpells: { EarthShield: 1 } });
        fireEvent.click(screen.getByRole("button", { name: "Sealed Earth Scroll ×2" }));
        const hints = screen.getAllByTestId("unseal-hint").map((h) => h.textContent);
        expect(hints[0]).toBe("Merge 3 at the Arcanum to make L2.");
        expect(hints[1]).toMatch(/^Learns Snare Trap at L1/);

        fireEvent.click(screen.getByRole("radio", { name: "Snare Trap" }));
        expect(screen.getByRole("radio", { name: "Snare Trap" })).toHaveAttribute(
            "aria-checked",
            "true"
        );
        fireEvent.click(screen.getByRole("button", { name: "Unseal" }));

        const game = store.getState().game;
        expect(game.sealedScrolls).toEqual({ earth: 1 });
        expect(game.sealOffers).toEqual({});
        expect(game.scrolls).toEqual({ SnareTrap: { 1: 1 } });
        expect(screen.getByText("Unsealed Snare Trap — L1 scroll added")).toBeInTheDocument();
        expect(screen.getByText("Choose a seal to open it.")).toBeInTheDocument();
    });

    it("shows a single-spell pool as the result, with one confirm button", () => {
        open({ sealedScrolls: { frost: 1 } });
        fireEvent.click(screen.getByRole("button", { name: "Sealed Frost Scroll ×1" }));
        expect(offerCards()).toHaveLength(1);
        expect(screen.getByRole("radio", { name: "Frostbolt" })).toHaveAttribute(
            "aria-checked",
            "true"
        );

        fireEvent.click(screen.getByRole("button", { name: "Unseal" }));
        expect(store.getState().game.sealedScrolls).toEqual({});
        expect(store.getState().game.scrolls).toEqual({ Frostbolt: { 1: 1 } });
        expect(screen.getByText("No sealed scrolls. Find them in dungeons.")).toBeInTheDocument();
    });
});
