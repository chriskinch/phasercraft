import { describe, expect, it } from "vitest";
import Enemy from "./Enemy";
import Miniboss from "./Miniboss";
import AscensionBoss from "./boss/AscensionBoss";
import { applyCC } from "./applyCC";

describe("applyCC", () => {
    it.each([
        [Enemy, 1],
        [Miniboss, 0.5],
        [AscensionBoss, 0.5],
    ] as const)("uses the entity's duration multiplier", (Entity, multiplier) => {
        const enemy = Object.create(Entity.prototype) as Enemy;
        expect(enemy.cc_duration_mult).toBe(multiplier);
        expect(applyCC(enemy, 7)).toBe(7 * multiplier);
        expect(applyCC(enemy, 0.75)).toBe(0.75 * multiplier);
    });
});
