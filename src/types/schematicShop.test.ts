// @vitest-environment node
import { describe, it, expect } from "vitest";
import {
    INITIAL_RECIPES,
    RECIPES,
    SCHEMATIC_RESTOCK_MS,
    SCHEMATIC_SHOP_SIZE,
    recipeById,
    schematicPrice,
    schematicRestockRemaining,
    schematicStock,
    schematicWindow,
} from "./game";

// Blacksmith schematic shop (Step 4c): a stateless 24h rotation.
describe("schematic shop stock", () => {
    const windows = Array.from({ length: 50 }, (_, i) => 20_000 + i);

    it("offers SCHEMATIC_SHOP_SIZE distinct real, non-starter recipes per window", () => {
        for (const w of windows) {
            const stock = schematicStock(w);
            expect(stock).toHaveLength(SCHEMATIC_SHOP_SIZE);
            expect(new Set(stock).size).toBe(SCHEMATIC_SHOP_SIZE);
            stock.forEach((id) => {
                expect(recipeById(id)).toBeDefined();
                expect(INITIAL_RECIPES).not.toContain(id);
            });
        }
    });

    it("is the same for the same window and rotates across windows", () => {
        expect(schematicStock(20_000)).toEqual(schematicStock(20_000));
        const seen = new Set(windows.flatMap(schematicStock));
        expect(seen.size).toBe(RECIPES.length - INITIAL_RECIPES.length);
    });

    it("rolls over every 24h, with a countdown to the next window", () => {
        const start = 20_000 * SCHEMATIC_RESTOCK_MS;
        expect(schematicWindow(start)).toBe(20_000);
        expect(schematicWindow(start + SCHEMATIC_RESTOCK_MS - 1)).toBe(20_000);
        expect(schematicWindow(start + SCHEMATIC_RESTOCK_MS)).toBe(20_001);
        expect(schematicRestockRemaining(start + 1000)).toBe(SCHEMATIC_RESTOCK_MS - 1000);
    });

    it("prices a schematic at 5x its recipe's craft coins", () => {
        expect(schematicPrice(recipeById("frostfang-blade")!)).toBe(1125);
        expect(schematicPrice(recipeById("hexbone-staff")!)).toBe(5000);
    });
});
