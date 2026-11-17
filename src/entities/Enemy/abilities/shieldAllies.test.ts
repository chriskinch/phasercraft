import { describe, it, expect, vi } from "vitest";
import type Health from "@entities/Resources/Health";
import type { ShieldAlliesAbilityDef } from "@/types/game";
import { attachShieldAllies, breakShield, shieldOf } from "./shieldAllies";
import { makeWorld } from "./testFixtures";

const def: ShieldAlliesAbilityDef = { kind: "shieldAllies", radius: 100, interval: 4, amount: 0.3 };

describe("shieldAllies", () => {
    it("pulses every interval on the scene clock", () => {
        const { makeEnemy, timers } = makeWorld();
        attachShieldAllies(makeEnemy(), def);

        expect(timers).toHaveLength(1);
        expect(timers[0]!.delay).toBe(4000);
    });

    it("shields allies in range (not itself) for amount × max health, with a bubble", () => {
        const { makeEnemy, tick, images } = makeWorld();
        const support = makeEnemy();
        const near = makeEnemy(50, 0);
        const far = makeEnemy(300, 0);
        attachShieldAllies(support, def);

        tick();

        expect(shieldOf(near)).toBe(30);
        expect(shieldOf(far)).toBe(0);
        expect(shieldOf(support)).toBe(0);
        expect(images).toHaveLength(1);
        expect(near.add).toHaveBeenCalledWith(images[0]);
    });

    it("absorbs damage, then breaks and lets the rest through", () => {
        const { makeEnemy, tick, images } = makeWorld();
        const ally = makeEnemy(50, 0);
        attachShieldAllies(makeEnemy(), def);
        tick();

        ally.health.adjustValue(-20);
        expect(ally.health.stats.value).toBe(100);
        expect(shieldOf(ally)).toBe(10);

        ally.health.adjustValue(-25);
        expect(ally.health.stats.value).toBe(85);
        expect(shieldOf(ally)).toBe(0);
        expect(images[0]!.destroy).toHaveBeenCalledTimes(1);

        ally.health.adjustValue(-5);
        expect(ally.health.stats.value).toBe(80);
    });

    it("shows no damage number for a hit absorbed whole", () => {
        const { makeEnemy, tick } = makeWorld();
        const ally = makeEnemy(50, 0);
        const container = { add: vi.fn() };
        Object.assign(ally.health, { container });
        attachShieldAllies(makeEnemy(), def);
        tick();

        ally.health.adjustValue(-10, "physical");

        expect(container.add).not.toHaveBeenCalled();
    });

    it("never absorbs heals", () => {
        const { makeEnemy, tick } = makeWorld();
        const ally = makeEnemy(50, 0);
        ally.health.stats.value = 50;
        attachShieldAllies(makeEnemy(), def);
        tick();

        ally.health.adjustValue(10);

        expect(ally.health.stats.value).toBe(60);
        expect(shieldOf(ally)).toBe(30);
    });

    it("refreshes on the next pulse, never stacks", () => {
        const { makeEnemy, tick, images } = makeWorld();
        const ally = makeEnemy(50, 0);
        attachShieldAllies(makeEnemy(), def);
        tick();
        ally.health.adjustValue(-20);

        tick();
        tick();

        expect(shieldOf(ally)).toBe(30);
        expect(images).toHaveLength(1);
    });

    it("re-shields after a break", () => {
        const { makeEnemy, tick, images } = makeWorld();
        const ally = makeEnemy(50, 0);
        attachShieldAllies(makeEnemy(), def);
        tick();
        ally.health.adjustValue(-40);

        tick();

        expect(shieldOf(ally)).toBe(30);
        expect(images).toHaveLength(2);
    });

    it("does not pulse while stunned", () => {
        const { makeEnemy, tick } = makeWorld();
        const support = makeEnemy();
        const ally = makeEnemy(50, 0);
        support.isStunned = () => true;
        attachShieldAllies(support, def);

        tick();

        expect(shieldOf(ally)).toBe(0);
    });

    it("breaks its shields when the support dies", () => {
        const { makeEnemy, tick, timers, images } = makeWorld();
        const support = makeEnemy();
        const ally = makeEnemy(50, 0);
        attachShieldAllies(support, def);
        tick();

        support.alive = false;
        support.emit("enemy:dead", support);

        expect(shieldOf(ally)).toBe(0);
        expect(images[0]!.destroy).toHaveBeenCalledTimes(1);
        expect(timers[0]!.remove).toHaveBeenCalledTimes(1);
        ally.health.adjustValue(-10);
        expect(ally.health.stats.value).toBe(90);
    });

    it("leaves a shield another support took over", () => {
        const { makeEnemy, tick } = makeWorld();
        const weak = makeEnemy(-10, 0);
        const ally = makeEnemy(50, 0);
        const weakHandle = attachShieldAllies(weak, { ...def, amount: 0.1 });
        attachShieldAllies(makeEnemy(10, 0), def);
        tick();

        weakHandle.cleanup();

        expect(shieldOf(ally)).toBe(30);
    });

    it("cleanup releases timer, listener and shields, and is idempotent", () => {
        const { makeEnemy, tick, timers } = makeWorld();
        const support = makeEnemy();
        const ally = makeEnemy(50, 0);
        const handle = attachShieldAllies(support, def);
        tick();

        handle.cleanup();
        handle.cleanup();
        tick();

        expect(handle.kind).toBe("shieldAllies");
        expect(shieldOf(ally)).toBe(0);
        expect((ally.health as Health).absorb).toBeNull();
        expect(timers[0]!.remove).toHaveBeenCalledTimes(1);
        expect(support.listenerCount("enemy:dead")).toBe(0);
        expect(() => breakShield(ally)).not.toThrow();
    });
});
