import { describe, expect, it } from "vitest";
import {
    ARMORY_RESTOCK_BASE_COST as BASE,
    ARMORY_RESTOCK_GROWTH as GROWTH,
    ARMORY_RESTOCK_RESET_MS as RESET,
    afterRestock,
    freshArmoryRestock,
    migrateArmoryRestock,
    restockCost,
    restockResetIn,
} from "./armoryRestock";

describe("armory restock cost", () => {
    it("starts at the base and escalates with each restock", () => {
        let s = freshArmoryRestock();
        expect(restockCost(s, 1000)).toBe(BASE);
        s = afterRestock(s, 1000);
        expect(restockCost(s, 2000)).toBe(BASE * GROWTH);
        s = afterRestock(s, 2000);
        expect(restockCost(s, 3000)).toBe(BASE * GROWTH ** 2);
    });

    it("resets once the period has passed since the first restock", () => {
        let s = afterRestock(freshArmoryRestock(), 1000);
        s = afterRestock(s, 1000 + RESET - 1);
        expect(restockCost(s, 1000 + RESET - 1)).toBe(BASE * GROWTH ** 2);
        expect(restockResetIn(s, 1000 + RESET - 1)).toBe(1);
        expect(restockCost(s, 1000 + RESET)).toBe(BASE);
        expect(restockResetIn(s, 1000 + RESET)).toBe(0);
        expect(afterRestock(s, 1000 + RESET)).toEqual({ count: 1, since: 1000 + RESET });
    });

    it("migrates a missing or bad save value to fresh", () => {
        expect(migrateArmoryRestock(undefined)).toEqual(freshArmoryRestock());
        expect(migrateArmoryRestock({ count: "x", since: 1 })).toEqual(freshArmoryRestock());
        expect(migrateArmoryRestock({ count: 2, since: 5 })).toEqual({ count: 2, since: 5 });
    });
});
