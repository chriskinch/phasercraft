// @vitest-environment node
import { describe, it, expect } from "vitest";
import { gameReducer, buySpecial, refreshMerchant } from "./gameReducer";
import type { GameState } from "./gameReducer";
import { merchantSpecialStock, specialById, specialBuyPrice } from "@/types/game";

// First window that stocks at least one special, and one special it does not stock.
const WINDOW = Array.from({ length: 1000 }, (_, w) => w).find(
    (w) => merchantSpecialStock(w).length > 0
)!;
const ON_SALE = merchantSpecialStock(WINDOW)[0]!;
const NOT_ON_SALE = ["void-pearl", "ember-core", "frost-shard", "troll-heart"].find(
    (id) => !merchantSpecialStock(WINDOW).includes(id)
)!;
const PRICE = specialBuyPrice(specialById(ON_SALE)!);

const state = (over: Partial<GameState> = {}): GameState => {
    const init = gameReducer(undefined, { type: "@@INIT" });
    return {
        ...init,
        coins: 1000,
        specials: {},
        merchant: { ...init.merchant, partsWindow: WINDOW, specialsBought: [] },
        ...over,
    };
};

describe("buySpecial", () => {
    it("buys a stocked special: coins down, special owned, marked bought", () => {
        const next = gameReducer(state(), buySpecial(ON_SALE));
        expect(next.coins).toBe(1000 - PRICE);
        expect(next.specials[ON_SALE]).toBe(1);
        expect(next.merchant.specialsBought).toEqual([ON_SALE]);
    });

    it("stocks one of each: a second buy in the same window is refused", () => {
        const once = gameReducer(state(), buySpecial(ON_SALE));
        expect(gameReducer(once, buySpecial(ON_SALE))).toBe(once);
    });

    it("refuses a special not on sale, an unknown id, the Soul Prism, or when short of coins", () => {
        const s = state();
        expect(gameReducer(s, buySpecial(NOT_ON_SALE))).toBe(s);
        expect(gameReducer(s, buySpecial("nope"))).toBe(s);
        expect(gameReducer(s, buySpecial("soul-prism"))).toBe(s);
        const poor = state({ coins: PRICE - 1 });
        expect(gameReducer(poor, buySpecial(ON_SALE))).toBe(poor);
    });

    it("a window rollover forgets what was bought", () => {
        const bought = gameReducer(state(), buySpecial(ON_SALE));
        expect(gameReducer(bought, refreshMerchant(WINDOW)).merchant.specialsBought).toEqual([
            ON_SALE,
        ]);
        expect(gameReducer(bought, refreshMerchant(WINDOW + 1)).merchant.specialsBought).toEqual(
            []
        );
    });
});
