import { beforeEach, describe, expect, it, vi } from "vitest";
import { augmentParams, hasAugment, AUGMENT_PARAMS } from "@/lib/augments";
import type { AugmentId } from "@/types/augments";
import Heal from "./Heal";

// Swift Prayer (#947, docs/specs/passives.md → Legendary): Heal has no wind-up
// and heals 20% less. Phaser is mocked at the entity seam: Spell is a stub
// whose augment hook reads the test's active augments through the real helper.

let active: AugmentId[] = [];
const healFromSpell = vi.fn();

vi.mock("@helpers/playerAugments", () => ({ playerAugments: () => active }));
vi.mock("./spellHealAugments", () => ({
    healFromSpell: (...args: unknown[]) => healFromSpell(...args),
}));
vi.mock("./Spell", () => ({
    default: class {
        castTime?: number;
        constructor(config: { castTime?: number }) {
            this.castTime = config.castTime;
        }
        hasAugment(id: AugmentId) {
            return hasAugment(active, id);
        }
        augmentParams(id: AugmentId) {
            return augmentParams(active, id);
        }
        setValue() {
            return { amount: 100, crit: false };
        }
    },
}));

beforeEach(() => {
    active = [];
    healFromSpell.mockClear();
});

const cast = () => {
    const heal = new Heal({} as never);
    const target = { health: {} };
    heal.effect(target as never);
    return { heal, amount: healFromSpell.mock.calls[0]![2] as number };
};

describe("Swift Prayer", () => {
    it("keeps the wind-up and full healing when inactive", () => {
        const { heal, amount } = cast();
        expect(heal.windUpTime()).toBe(1);
        expect(amount).toBe(100);
    });

    it("has no wind-up and heals x0.8 when active", () => {
        active = ["swiftPrayer"];
        const { heal, amount } = cast();
        expect(heal.windUpTime()).toBe(0);
        expect(amount).toBeCloseTo(
            100 * (1 - AUGMENT_PARAMS.swiftPrayer.healingReductionPct / 100)
        );
        expect(amount).toBeCloseTo(80);
    });

    it("is unaffected by another legendary, and stacks with Overflow", () => {
        active = ["judgement"];
        expect(cast().amount).toBe(100);
        healFromSpell.mockClear();
        active = ["swiftPrayer", "overflow"];
        const { heal, amount } = cast();
        expect(heal.windUpTime()).toBe(0);
        expect(amount).toBeCloseTo(80);
    });

    it("reads the augment live: swapping out restores the wind-up", () => {
        const heal = new Heal({} as never);
        active = ["swiftPrayer"];
        expect(heal.windUpTime()).toBe(0);
        active = [];
        expect(heal.windUpTime()).toBe(1);
    });
});
