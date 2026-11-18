import { describe, it, expect } from "vitest";
import type { StatusEffect } from "@entities/UI/StatusEffects";
import { EFFECT_PULSE_MS } from "@entities/Effects/effectDefs";
import type { EnrageAbilityDef } from "@/types/game";
import { attachEnrage } from "./enrage";
import { makeWorld } from "./testFixtures";

const def: EnrageAbilityDef = { kind: "enrage", threshold: 0.5, speed: 1.5 };

const slow = { name: "slow", duration: 1, value: { speed: (bs: number) => -bs * 0.5 } };

function setup() {
    const world = makeWorld();
    const enemy = world.makeEnemy();
    const handle = attachEnrage(enemy, def);
    const setHealth = (value: number): void => {
        enemy.health.stats.value = value;
        world.tick();
    };
    return { ...world, enemy, handle, setHealth };
}

describe("enrage", () => {
    it("checks on the scene clock pulse", () => {
        const { timers } = setup();
        expect(timers).toHaveLength(1);
        expect(timers[0]!.delay).toBe(EFFECT_PULSE_MS);
    });

    it("does nothing above the threshold", () => {
        const { enemy, setHealth } = setup();
        setHealth(51);
        expect(enemy.stats.speed).toBe(100);
    });

    it("multiplies speed while health is at or below threshold × max", () => {
        const { enemy, setHealth } = setup();
        setHealth(50);
        expect(enemy.stats.speed).toBe(150);
        expect(enemy.base_stats.speed).toBe(100);
        expect(enemy.effects.has("enrage")).toBe(true);
    });

    it("never stacks across pulses", () => {
        const { enemy, setHealth } = setup();
        setHealth(40);
        setHealth(20);
        expect(enemy.stats.speed).toBe(150);
    });

    it("lapses once health is back above the threshold, and returns below it", () => {
        const { enemy, setHealth, expireEffects } = setup();
        setHealth(40);

        setHealth(60);
        expireEffects();
        expect(enemy.stats.speed).toBe(100);

        setHealth(30);
        expect(enemy.stats.speed).toBe(150);
    });

    it("lapses when max health drops so the ratio is back above the threshold", () => {
        const { enemy, setHealth, expireEffects } = setup();
        setHealth(40);

        enemy.health.stats.max = 60;
        setHealth(40);
        expireEffects();

        expect(enemy.stats.speed).toBe(100);
    });

    it("adds to banes, both off base stats", () => {
        const { enemy, setHealth } = setup();
        setHealth(10);

        enemy.banes.calculate([slow as unknown as StatusEffect]);
        expect(enemy.stats.speed).toBe(100);

        enemy.banes.calculate([]);
        expect(enemy.stats.speed).toBe(150);
    });

    it("does not enrage a dead enemy", () => {
        const { enemy, setHealth } = setup();
        enemy.alive = false;
        setHealth(10);
        expect(enemy.stats.speed).toBe(100);
    });

    it("cleanup stops the pulse and is idempotent", () => {
        const { handle, timers } = setup();
        handle.cleanup();
        handle.cleanup();
        expect(handle.kind).toBe("enrage");
        expect(timers[0]!.remove).toHaveBeenCalledTimes(1);
    });
});
