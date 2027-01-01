import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import {
    ARMORY_RESTOCK_BASE_COST,
    ARMORY_RESTOCK_GROWTH,
    ARMORY_RESTOCK_RESET_MS,
} from "@/lib/armoryRestock";
import { renderWithProviders } from "@ui/test-utils/renderWithProviders";
import Armory from "@components/Armory";

// Armory now drives its UI off the REST `useArmory` hook (Phase 8), so these
// tests mock `fetch` and `VITE_ARMORY_URL` rather than Apollo. They cover the
// three states: in-flight (loading), loaded (stock rendered), and the graceful
// "merchant unavailable" state (no endpoint configured, or the request failed).

const sampleItems = [
    {
        id: "item-1",
        name: "Sword of Testing",
        category: "sword",
        set: "weapon",
        icon: "sword_1",
        quality: "rare",
        qualitySort: 3,
        cost: 40,
        pool: 50,
        stats: [{ id: "stat-1", name: "attack_power", value: 12 }],
    },
];

describe("Armory template", () => {
    beforeEach(() => {
        vi.stubEnv("VITE_ARMORY_URL", "http://test.local/api/armory");
    });

    afterEach(() => {
        vi.unstubAllEnvs();
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it("renders the loading state, then the stock once items load", async () => {
        vi.stubGlobal(
            "fetch",
            vi.fn().mockResolvedValue({ ok: true, json: async () => sampleItems })
        );

        renderWithProviders(<Armory />, { preloadedGame: { coins: 100, filters: [] } });

        expect(screen.getByText("Loading...")).toBeInTheDocument();

        await waitFor(() => expect(screen.queryByText("Loading...")).not.toBeInTheDocument());
        // Ready state renders the merchant controls and the loaded item.
        expect(screen.getByText("Restock")).toBeInTheDocument();
        expect(screen.getAllByAltText("Loot!").length).toBeGreaterThan(0);
    });

    it.each([
        { sort: "Quality", order: ["rare", "fine", "common"] },
        { sort: "Stats", order: ["fine", "rare", "common"] },
    ])("keeps the $sort order and both stat filters after restocking", async ({ sort, order }) => {
        const ap = { id: "ap", name: "attack_power", value: 12 };
        const mp = { id: "mp", name: "magic_power", value: 8 };
        const item = { ...sampleItems[0]!, stats: [ap, mp] };
        // Neither sort matches the server order. Each partial match must stay hidden.
        const stock = (batch: string) => [
            { ...item, id: batch + "common", quality: "common", qualitySort: 1, pool: 25 },
            { ...item, id: batch + "ap", stats: [ap] },
            { ...item, id: batch + "rare", pool: 45 },
            { ...item, id: batch + "mp", stats: [mp] },
            { ...item, id: batch + "fine", quality: "fine", qualitySort: 2, pool: 50 },
        ];
        // happy-dom measures a zero-size grid. Use Stock's fallback page size.
        vi.stubGlobal("ResizeObserver", undefined);
        let batch = "old-";
        vi.stubGlobal("fetch", async (url: string) => {
            if (url.endsWith("/store/create")) batch = "new-";
            return Response.json(url.endsWith("/items") ? stock(batch) : {});
        });

        renderWithProviders(<Armory />, {
            preloadedGame: { coins: ARMORY_RESTOCK_BASE_COST, filters: [] },
        });
        const visibleIds = () =>
            Array.from(screen.getByTestId("armory-stock").children, (tile) =>
                tile.getAttribute("data-tooltip-id")
            );
        fireEvent.click(await screen.findByText(sort));
        fireEvent.click(screen.getByText("AP"));
        fireEvent.click(screen.getByText("MP"));
        expect(visibleIds()).toEqual(order.map((id) => "old-" + id));

        fireEvent.click(screen.getByText("Restock"));
        await waitFor(() => expect(visibleIds()).toEqual(order.map((id) => "new-" + id)));
    });

    it("shows the merchant-unavailable state when no endpoint is configured", async () => {
        vi.stubEnv("VITE_ARMORY_URL", "");

        renderWithProviders(<Armory />, { preloadedGame: { coins: 100, filters: [] } });

        await waitFor(() =>
            expect(screen.getByText(/merchant is currently unavailable/i)).toBeInTheDocument()
        );
    });

    it("shows the merchant-unavailable state when the request fails", async () => {
        vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("network down")));

        renderWithProviders(<Armory />, { preloadedGame: { coins: 100, filters: [] } });

        await waitFor(() =>
            expect(screen.getByText(/merchant is currently unavailable/i)).toBeInTheDocument()
        );
    });
});

describe("Armory restock cost", () => {
    beforeEach(() => {
        vi.stubEnv("VITE_ARMORY_URL", "http://test.local/api/armory");
        vi.stubGlobal(
            "fetch",
            vi.fn().mockResolvedValue({ ok: true, json: async () => sampleItems })
        );
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllEnvs();
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it("drops back to the base price when the reset passes while open", async () => {
        vi.useFakeTimers({ shouldAdvanceTime: true });
        const now = Date.now();
        const escalated = ARMORY_RESTOCK_BASE_COST * ARMORY_RESTOCK_GROWTH;
        renderWithProviders(<Armory />, {
            preloadedGame: {
                coins: ARMORY_RESTOCK_BASE_COST,
                filters: [],
                armoryRestock: { count: 1, since: now - ARMORY_RESTOCK_RESET_MS + 1000 },
            },
        });
        expect(await screen.findByText(`Cost ${escalated}`)).toBeInTheDocument();
        expect(screen.getByText("Restock")).toBeDisabled();
        act(() => vi.advanceTimersByTime(1000));
        expect(await screen.findByText(`Cost ${ARMORY_RESTOCK_BASE_COST}`)).toBeInTheDocument();
        expect(screen.getByText("Restock")).toBeEnabled();
    });

    it("charges the escalating price and disables restock when unaffordable", async () => {
        const { store } = renderWithProviders(<Armory />, {
            preloadedGame: { coins: 120, filters: [] },
        });
        await screen.findByText(`Cost ${ARMORY_RESTOCK_BASE_COST}`);
        const button = screen.getByText("Restock");
        fireEvent.click(button);
        await waitFor(() =>
            expect(store.getState().game.coins).toBe(120 - ARMORY_RESTOCK_BASE_COST)
        );
        const next = ARMORY_RESTOCK_BASE_COST * ARMORY_RESTOCK_GROWTH;
        expect(await screen.findByText(`Cost ${next}`)).toBeInTheDocument();
        expect(button).toBeDisabled();
    });

    it("charges nothing when the restock fails", async () => {
        const { store } = renderWithProviders(<Armory />, {
            preloadedGame: { coins: 120, filters: [] },
        });
        await screen.findByText(`Cost ${ARMORY_RESTOCK_BASE_COST}`);
        const button = screen.getByText("Restock");
        vi.mocked(fetch).mockRejectedValue(new Error("network down"));
        fireEvent.click(button);
        await waitFor(() => expect(button).toBeEnabled());
        expect(store.getState().game.coins).toBe(120);
        expect(screen.getByText(`Cost ${ARMORY_RESTOCK_BASE_COST}`)).toBeInTheDocument();
    });

    it("restocks at the ceiling the player's unlocked biomes allow", async () => {
        renderWithProviders(<Armory />, {
            preloadedGame: { coins: 120, filters: [], unlockedBiomes: ["forest", "desert"] },
        });
        await screen.findByText(`Cost ${ARMORY_RESTOCK_BASE_COST}`);
        fireEvent.click(screen.getByText("Restock"));
        await waitFor(() => {
            const create = vi
                .mocked(fetch)
                .mock.calls.find(([url]) => String(url).endsWith("/store/create"));
            expect(create).toBeDefined();
            expect(JSON.parse(String(create![1]?.body))).toEqual({ amount: 45, ceiling: "epic" });
        });
    });
});
