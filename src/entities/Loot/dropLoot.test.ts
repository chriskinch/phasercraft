import { describe, expect, it, vi } from "vitest";
import Coin from "@entities/Loot/Coin";
import Special from "@entities/Loot/Special";
import { dropLoot, rollLoot } from "./dropLoot";

vi.mock("@entities/Loot/Coin", () => ({ default: vi.fn() }));
vi.mock("@entities/Loot/Gem", () => ({ default: vi.fn() }));
vi.mock("@entities/Loot/Special", () => ({ default: vi.fn() }));
vi.mock("@entities/Loot/SealedScroll", () => ({ default: vi.fn() }));
vi.mock("@entities/Loot/PassiveScroll", () => ({ default: vi.fn() }));
vi.mock("@entities/Loot/Schematic", () => ({ dropSchematic: vi.fn() }));
vi.mock("@entities/Loot/Crafting", () => ({ default: vi.fn() }));

describe("rollLoot", () => {
    it("drops the whole hundreds, the remainder as a chance", () => {
        const table = [{ name: "coin" as const, rate: 150, bonus: 0 }];
        expect(rollLoot(table, () => 0.4)).toEqual(["coin", "coin"]);
        expect(rollLoot(table, () => 0.6)).toEqual(["coin"]);
    });
});

describe("dropLoot", () => {
    it("spawns each drop with no bestiary source when no entry is given", () => {
        const scene = {} as never;
        dropLoot(
            [
                { name: "coin", rate: 100, bonus: 0 },
                { name: "special", rate: 100, bonus: 0 },
            ],
            { scene, x: 1, y: 2, boss: true, difficulty: 1, tier: 1, coin_multiplier: 10 },
            () => 0.99
        );

        expect(vi.mocked(Coin)).toHaveBeenCalledWith({ scene, x: 1, y: 2, coin_multiplier: 10 });
        expect(vi.mocked(Special)).toHaveBeenCalledWith({ scene, x: 1, y: 2 });
    });
});
