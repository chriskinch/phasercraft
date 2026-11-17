import { describe, it, expect } from "vitest";
import type { StatusEffect } from "@entities/UI/StatusEffects";
import type { HasteAbilityDef } from "@/types/game";
import { HASTE_SCAN_MS, attachHaste } from "./haste";
import { makeWorld } from "./testFixtures";

const def: HasteAbilityDef = { kind: "haste", radius: 100, speed: 1.5, attack_speed: 2 };

describe("haste", () => {
    it("scans on the scene clock", () => {
        const { makeEnemy, timers } = makeWorld();
        attachHaste(makeEnemy(), def);

        expect(timers).toHaveLength(1);
        expect(timers[0]!.delay).toBe(HASTE_SCAN_MS);
    });

    it("boons allies in range, not itself or allies out of range", () => {
        const { makeEnemy, tick } = makeWorld();
        const support = makeEnemy(0, 0);
        const near = makeEnemy(60, 80);
        const far = makeEnemy(200, 0);
        attachHaste(support, def);

        tick();

        expect(near.stats.speed).toBe(150);
        expect(near.stats.attack_speed).toBe(1);
        expect(far.stats.speed).toBe(100);
        expect(support.stats.speed).toBe(100);
    });

    it("expires when the ally leaves range, and returns when it comes back", () => {
        const { makeEnemy, tick } = makeWorld();
        const support = makeEnemy();
        const ally = makeEnemy(50, 0);
        attachHaste(support, def);
        tick();

        ally.x = 150;
        tick();
        expect(ally.stats.speed).toBe(100);
        expect(ally.stats.attack_speed).toBe(2);

        ally.x = 50;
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

    it("sits on top of banes, and survives their recalculation", () => {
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

    it("releases its boons when the support dies", () => {
        const { makeEnemy, tick, timers } = makeWorld();
        const support = makeEnemy();
        const ally = makeEnemy(10, 0);
        attachHaste(support, def);
        tick();

        support.alive = false;
        support.emit("enemy:dead", support);

        expect(ally.stats.speed).toBe(100);
        expect(ally.banes.hasBoon(support)).toBe(false);
        expect(timers[0]!.remove).toHaveBeenCalledTimes(1);
    });

    it("cleanup releases timer, listener and boons, and is idempotent", () => {
        const { makeEnemy, tick, timers } = makeWorld();
        const support = makeEnemy();
        const ally = makeEnemy(10, 0);
        const handle = attachHaste(support, def);
        tick();

        handle.cleanup();
        handle.cleanup();
        tick();

        expect(handle.kind).toBe("haste");
        expect(ally.stats.speed).toBe(100);
        expect(timers[0]!.remove).toHaveBeenCalledTimes(1);
        expect(support.listenerCount("enemy:dead")).toBe(0);
    });
});
