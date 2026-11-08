// @vitest-environment node
import { describe, it, expect, vi } from "vitest";
import { promoteToMiniboss } from "./area";

// promoteToMiniboss runs each ability through its kind's miniboss scaler (#622).
// No shipped species has abilities yet, so a stand-in creature is mocked in.

const { enrage, summon, split } = vi.hoisted(() => ({
    enrage: { kind: "enrage", threshold: 0.5, speed: 1.5 },
    summon: { kind: "summon", species: "slime", count: 2, interval: 5, cap: 3 },
    split: { kind: "split", species: "slime", count: 2, scale: 0.5, hp: 0.25 },
}));
vi.mock("@config/enemies.json", () => ({
    default: {
        slime: {
            type: "Melee",
            tier: 1,
            damage: 10,
            speed: 50,
            range: 40,
            attack_speed: 1.5,
            health_max: 50,
            health_regen_rate: 0,
            coin_multiplier: 1,
            loot_table: [],
            abilities: [enrage, summon, split],
        },
    },
}));

describe("promoteToMiniboss abilities", () => {
    it("passes abilities through their kind's scaler", () => {
        const { abilities } = promoteToMiniboss("slime");

        expect(abilities).toEqual([
            enrage,
            // Summon count +1, cap ×2 (#628).
            { ...summon, count: 3, cap: 6 },
            split,
        ]);
        abilities!.forEach((def, i) => expect(def).not.toBe([enrage, summon, split][i]));
        expect(summon).toMatchObject({ count: 2, cap: 3 });
    });
});
