// @vitest-environment node
import { describe, it, expect } from "vitest";
import { generateItem, getQuality } from "./generateItem";
import { createStoredItem } from "./item";
import { Categories, Stats } from "./constants";
import { validate, itemContract } from "../../../test/contract/armoryContract";

const categories = Object.values(Categories) as string[];
const statNames = Object.values(Stats) as string[];
const qualities = ["common", "fine", "rare", "epic", "legendary"];

describe("generateItem", () => {
    it("produces a structurally valid item over many random rolls", () => {
        for (let i = 0; i < 250; i++) {
            const stored = createStoredItem();
            // The stored shape must satisfy the legacy contract exactly.
            expect(validate(itemContract, stored)).toEqual([]);
            expect(categories).toContain(stored.category);
            expect(qualities).toContain(stored.quality);
            expect(stored.qualitySort).toBeGreaterThanOrEqual(1);
            expect(stored.qualitySort).toBeLessThanOrEqual(5);
            expect(stored.icon.startsWith(`${stored.category}_`)).toBe(true);
            expect(stored.stats.length).toBeGreaterThan(0);
            for (const stat of stored.stats) {
                expect(statNames).toContain(stat.name);
                expect(typeof stat.value).toBe("number");
            }
        }
    });

    it("honours explicit overrides", () => {
        const item = generateItem({
            name: "Test Blade",
            category: "sword",
            quality: "legendary",
        });
        expect(item.name).toBe("Test Blade");
        expect(item.category).toBe("sword");
        expect(item.quality).toBe("legendary");
        expect(item.qualitySort).toBe(5);
        expect(item.cost).toBe(5000);
    });

    it("prices each quality (maintainer, 2026-12-08)", () => {
        const prices = (["common", "fine", "rare", "epic", "legendary"] as const).map(
            (quality) => generateItem({ quality }).cost
        );
        expect(prices).toEqual([20, 80, 300, 1200, 5000]);
    });

    it("rejects an unknown quality override", () => {
        // Request bodies are untyped JSON at runtime.
        const input = { quality: "mythic" } as unknown as Parameters<typeof generateItem>[0];
        expect(() => generateItem(input)).toThrow("Unknown item quality: mythic");
    });

    it("passes an unknown quality through when every derived field is supplied", () => {
        const input = {
            quality: "mythic",
            qualitySort: 9,
            cost: 1,
            pool: 1,
            stats: { attack_power: 1 },
        } as unknown as Parameters<typeof generateItem>[0];
        expect(generateItem(input).quality).toBe("mythic");
    });

    it("converts a stats override into id'd stat entries", () => {
        const item = generateItem({ stats: { attack_power: 12, defence: 7 } });
        const byName = Object.fromEntries(item.stats.map((s) => [s.name, s]));
        expect(item.stats).toHaveLength(2);
        expect(byName.attack_power?.value).toBe(12);
        expect(byName.defence?.value).toBe(7);
        for (const stat of item.stats) expect(typeof stat.id).toBe("string");
    });
});

describe("createStoredItem", () => {
    it("adds a unique id and a createdAt timestamp", () => {
        const a = createStoredItem();
        const b = createStoredItem();
        expect(a.id).not.toBe(b.id);
        expect(typeof a.id).toBe("string");
        expect(typeof a.createdAt).toBe("number");
    });
});

describe("getQuality", () => {
    it("rolls today's odds with no ceiling", () => {
        expect(getQuality(0.005)).toBe("legendary");
        expect(getQuality(0.05)).toBe("epic");
        expect(getQuality(0.2)).toBe("rare");
        expect(getQuality(0.5)).toBe("fine");
        expect(getQuality(0.9)).toBe("common");
    });

    it("folds rolls above the ceiling down to it (#1153)", () => {
        expect(getQuality(0.005, "epic")).toBe("epic");
        expect(getQuality(0.005, "rare")).toBe("rare");
        expect(getQuality(0.05, "rare")).toBe("rare");
        // Below the ceiling, the odds are unchanged.
        expect(getQuality(0.5, "rare")).toBe("fine");
        expect(getQuality(0.9, "rare")).toBe("common");
    });
});
