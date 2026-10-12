import { describe, it, expect, vi } from "vitest";
import { promoteToMiniboss } from "./area";

// promoteToMiniboss runs each ability through its kind's miniboss scaler (#622).
// No shipped species has abilities yet, so a stand-in creature is mocked in.

const enrage = vi.hoisted(() => ({ kind: "enrage", threshold: 0.5, speed: 1.5 }));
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
            abilities: [enrage],
        },
    },
}));

describe("promoteToMiniboss abilities", () => {
    it("passes abilities through their kind's scaler (enrage: unscaled copy)", () => {
        const { abilities } = promoteToMiniboss("slime");

        expect(abilities).toEqual([enrage]);
        expect(abilities![0]).not.toBe(enrage);
    });
});
