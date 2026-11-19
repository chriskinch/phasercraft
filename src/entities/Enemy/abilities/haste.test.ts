import { describe, it, expect } from "vitest";
import type { StatusEffect } from "@entities/UI/StatusEffects";
import { EFFECT_PULSE_MS } from "@entities/Effects/effectDefs";
import type { HasteAbilityDef } from "@/types/game";
import { attachHaste } from "./haste";
import { makeWorld } from "./testFixtures";

const def: HasteAbilityDef = { kind: "haste", radius: 100, speed: 1.5, attack_speed: 2 };

describe("haste", () => {
    it("pulses on the scene clock", () => {
        const { makeEnemy, timers } = makeWorld();
        attachHaste(makeEnemy(), def);

        expect(timers).toHaveLength(1);
        expect(timers[0]!.delay).toBe(EFFECT_PULSE_MS);
    });

    it("buffs allies in range, not itself or allies out of range", () => {
        const { makeEnemy, tick } = makeWorld();
        const support = makeEnemy(0, 0);
        const near = makeEnemy(60, 80);
        const far = makeEnemy(200, 0);
        attachHaste(support, def);

        tick();

        expect(near.stats.speed).toBe(150);
        expect(near.stats.attack_speed).toBe(1);
        expect(near.effects.has("haste", support)).toBe(true);
        expect(far.stats.speed).toBe(100);
        expect(support.stats.speed).toBe(100);
    });

    it("lapses once the ally leaves range, and returns when it comes back", () => {
        const { makeEnemy, tick, expireEffects } = makeWorld();
        const support = makeEnemy();
        const ally = makeEnemy(50, 0);
        attachHaste(support, def);
        tick();

        ally.x = 150;
        tick();
        expect(ally.stats.speed).toBe(150);
        expireEffects();
        expect(ally.stats.speed).toBe(100);
        expect(ally.stats.attack_speed).toBe(2);

        ally.x = 50;
        tick();
        expect(ally.stats.speed).toBe(150);
    });

    it("stays up while in range: each pulse refreshes it", () => {
        const { makeEnemy, tick, expireEffects } = makeWorld();
        const ally = makeEnemy(10, 0);
        attachHaste(makeEnemy(), def);

        tick();
        tick();
        expireEffects();
        tick();

        expect(ally.stats.speed).toBe(150);
    });

    it("does not stack across hasters: the strongest applies", () => {
        const { makeEnemy, tick } = makeWorld();
        const ally = makeEnemy();
        attachHaste(makeEnemy(10, 0), def);
        attachHaste(makeEnemy(-10, 0), { ...def, speed: 1.2 });

        tick();

        expect(ally.stats.speed).toBe(150);
    });

    it("adds to banes, and survives their recalculation", () => {
        const { makeEnemy, tick } = makeWorld();
        const ally = makeEnemy(10, 0);
        attachHaste(makeEnemy(), def);
        tick();
        const slow = { name: "slow", duration: 1, value: { speed: (bs: number) => -bs * 0.5 } };

        ally.banes.calculate([slow as unknown as StatusEffect]);
        expect(ally.stats.speed).toBe(100);

        ally.banes.calculate([]);
        expect(ally.stats.speed).toBe(150);
    });

    it("stops pulsing when the support dies; its buff lapses", () => {
        const { makeEnemy, tick, timers, expireEffects } = makeWorld();
        const support = makeEnemy();
        const ally = makeEnemy(10, 0);
        attachHaste(support, def);
        tick();

        support.alive = false;
        support.emit("enemy:dead", support);
        expireEffects();

        expect(ally.stats.speed).toBe(100);
        expect(ally.effects.has("haste", support)).toBe(false);
        expect(timers[0]!.remove).toHaveBeenCalledTimes(1);
    });

    it("cleanup releases timer and listener, and is idempotent", () => {
        const { makeEnemy, timers } = makeWorld();
        const support = makeEnemy();
        const handle = attachHaste(support, def);

        handle.cleanup();
        handle.cleanup();

        expect(handle.kind).toBe("haste");
        expect(timers[0]!.remove).toHaveBeenCalledTimes(1);
        expect(support.listenerCount("enemy:dead")).toBe(0);
    });
});
