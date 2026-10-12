import { describe, it, expect } from "vitest";
import { Events } from "phaser";
import Enemy from "@entities/Enemy/Enemy";
import Banes from "@entities/UI/Banes";
import type { StatusEffect } from "@entities/UI/StatusEffects";
import type { EnrageAbilityDef } from "@/types/game";
import { attachEnrage } from "./enrage";

// Constructor-free Enemy on the real prototype, with a real emitter standing
// in for its Health (which emits "change" on its own emitter) and real Banes.

const def: EnrageAbilityDef = { kind: "enrage", threshold: 0.5, speed: 1.5 };

interface FakeHealth extends Events.EventEmitter {
    stats: { value: number; max: number };
    setValue(value: number): void;
}

function makeHealth(max: number): FakeHealth {
    const health = new Events.EventEmitter() as FakeHealth;
    health.stats = { value: max, max };
    health.setValue = (value: number) => {
        health.stats.value = value;
        health.emit("change", health);
    };
    return health;
}

function makeEnemy(active: StatusEffect[] = []) {
    const enemy = Object.create(Enemy.prototype) as Enemy;
    const health = makeHealth(100);
    const banes = Object.create(Banes.prototype) as Banes;
    banes.entity = enemy;
    banes.getChildren = () => active;
    Object.assign(enemy, {
        alive: true,
        health,
        banes,
        base_stats: { speed: 100, damage: 10 },
        stats: { speed: 100, damage: 10 },
    });
    return { enemy, health, banes };
}

const slow = { name: "slow", duration: 1, value: { speed: (bs: number) => -bs * 0.5 } };

describe("enrage", () => {
    it("does nothing above the threshold", () => {
        const { enemy, health } = makeEnemy();
        attachEnrage(enemy, def);

        health.setValue(51);

        expect(enemy.stats.speed).toBe(100);
        expect(health.listenerCount("change")).toBe(1);
    });

    it("multiplies speed once health reaches threshold × max", () => {
        const { enemy, health } = makeEnemy();
        attachEnrage(enemy, def);

        health.setValue(50);

        expect(enemy.base_stats.speed).toBe(150);
        expect(enemy.stats.speed).toBe(150);
    });

    it("triggers once: never stacks on later hits", () => {
        const { enemy, health } = makeEnemy();
        attachEnrage(enemy, def);

        health.setValue(40);
        health.setValue(20);
        health.setValue(45);

        expect(enemy.stats.speed).toBe(150);
        expect(health.listenerCount("change")).toBe(0);
    });

    it("survives a bane recalculation, with banes applied on the enraged base", () => {
        const { enemy, health, banes } = makeEnemy();
        attachEnrage(enemy, def);
        health.setValue(10);

        banes.calculate([slow as unknown as StatusEffect]);
        expect(enemy.stats.speed).toBe(75);

        banes.calculate([]);
        expect(enemy.stats.speed).toBe(150);
    });

    it("re-applies banes already active when it triggers", () => {
        const { enemy, health } = makeEnemy([slow as unknown as StatusEffect]);
        attachEnrage(enemy, def);

        health.setValue(10);

        expect(enemy.stats.speed).toBe(75);
    });

    it("does not enrage a dead enemy", () => {
        const { enemy, health } = makeEnemy();
        attachEnrage(enemy, def);

        health.setValue(0);

        expect(enemy.stats.speed).toBe(100);
    });

    it("cleanup removes its health listener and is idempotent", () => {
        const { enemy, health } = makeEnemy();
        const handle = attachEnrage(enemy, def);

        handle.cleanup();
        expect(() => handle.cleanup()).not.toThrow();
        health.setValue(10);

        expect(handle.kind).toBe("enrage");
        expect(health.listenerCount("change")).toBe(0);
        expect(enemy.stats.speed).toBe(100);
    });
});
