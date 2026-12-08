// @vitest-environment node
import { describe, it, expect } from "vitest";
import {
    RECIPES,
    COMPONENT_DEFS,
    COMPONENT_TYPES,
    MERCHANT_RESTOCK_MS,
    MERCHANT_MAX_STOCK,
    merchantWindow,
    merchantRestockRemaining,
    merchantPartsBase,
    merchantSpecialStock,
    MERCHANT_SPECIAL_CHANCE,
    SPECIAL_DROP_POOL,
} from "./game";

describe("component defs", () => {
    it("gives every component type a non-empty tooltip description", () => {
        for (const type of COMPONENT_TYPES) {
            expect(COMPONENT_DEFS[type].description.length).toBeGreaterThan(0);
        }
    });
});

describe("merchant restock helpers", () => {
    it("merchantWindow buckets time into fixed restock windows", () => {
        expect(merchantWindow(0)).toBe(0);
        expect(merchantWindow(MERCHANT_RESTOCK_MS - 1)).toBe(0);
        expect(merchantWindow(MERCHANT_RESTOCK_MS)).toBe(1);
        expect(merchantWindow(MERCHANT_RESTOCK_MS * 3 + 5)).toBe(3);
    });

    it("merchantRestockRemaining counts down within the window", () => {
        expect(merchantRestockRemaining(0)).toBe(MERCHANT_RESTOCK_MS);
        expect(merchantRestockRemaining(MERCHANT_RESTOCK_MS - 1)).toBe(1);
        // Just past a boundary resets to nearly the full window again.
        expect(merchantRestockRemaining(MERCHANT_RESTOCK_MS + 1)).toBe(MERCHANT_RESTOCK_MS - 1);
    });

    it("merchantPartsBase is deterministic per window+type and within range", () => {
        for (const type of COMPONENT_TYPES) {
            for (let w = 0; w < 200; w++) {
                const value = merchantPartsBase(w, type);
                expect(value).toBe(merchantPartsBase(w, type)); // stable
                expect(value).toBeGreaterThanOrEqual(0);
                expect(value).toBeLessThanOrEqual(MERCHANT_MAX_STOCK);
            }
        }
    });

    it("merchantPartsBase varies across windows (not a constant)", () => {
        const values = new Set<number>();
        for (let w = 0; w < 50; w++) values.add(merchantPartsBase(w, "scrap"));
        expect(values.size).toBeGreaterThan(1);
    });
});

describe("component lore", () => {
    it("gives every component type non-empty lore text", () => {
        for (const type of COMPONENT_TYPES) {
            expect(COMPONENT_DEFS[type].lore.length).toBeGreaterThan(0);
        }
    });
});

describe("merchantSpecialStock", () => {
    const N = 20_000;
    const rolls = Array.from({ length: N }, (_, w) => merchantSpecialStock(w));

    it("is deterministic per window and only stocks pool specials (never the Soul Prism)", () => {
        const pool = SPECIAL_DROP_POOL.map((s) => s.id);
        for (let w = 0; w < 200; w++) {
            expect(merchantSpecialStock(w)).toEqual(rolls[w]);
            for (const id of rolls[w]!) expect(pool).toContain(id);
        }
        expect(rolls.flat()).not.toContain("soul-prism");
    });

    it("rolls each special independently at about MERCHANT_SPECIAL_CHANCE%", () => {
        const p = MERCHANT_SPECIAL_CHANCE / 100;
        for (const { id } of SPECIAL_DROP_POOL) {
            const rate = rolls.filter((r) => r.includes(id)).length / N;
            expect(rate).toBeGreaterThan(p * 0.8);
            expect(rate).toBeLessThan(p * 1.2);
        }
        // Several can share a window; most windows stock none.
        expect(rolls.some((r) => r.length >= 2)).toBe(true);
        expect(rolls.filter((r) => r.length === 0).length / N).toBeGreaterThan(0.5);
    });
});

describe("recipe prices (maintainer, 2026-12-08)", () => {
    it("never sells back for more than the craft costs in coins", () => {
        for (const r of RECIPES) expect(Math.round(r.result.cost / 3)).toBeLessThan(r.coins);
    });
});
