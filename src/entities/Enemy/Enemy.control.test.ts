import { describe, it, expect, vi } from "vitest";
import Enemy from "./Enemy";
import Banes from "@entities/UI/Banes";
import type { StatusEffect } from "@entities/UI/StatusEffects";
import { rootEnemy } from "./EnemyRoots";
import type { RootClock } from "./EnemyRoots";

// Control-state queries and their lifecycle (#698). Constructor-free fakes on
// the real Enemy and Banes prototypes; the bane group is a Set at its
// getChildren/remove seam and the clock only records timers.

vi.mock("@services/sfx", () => ({ playSfx: vi.fn(() => true) }));

const bane = (extra: Partial<StatusEffect>) =>
    ({ name: "b", duration: 1, value: {}, ...extra }) as StatusEffect;

function makeEnemy(effects: StatusEffect[] = []) {
    const enemy = Object.create(Enemy.prototype) as Enemy;
    const banes = Object.create(Banes.prototype) as Banes;
    const children = new Set(effects);
    Object.assign(banes, {
        entity: enemy,
        timers: {},
        getChildren: () => [...children],
        remove: (effect: StatusEffect) => children.delete(effect),
    });
    const timers: { remove: ReturnType<typeof vi.fn> }[] = [];
    const time = {
        delayedCall: vi.fn(() => {
            const timer = { remove: vi.fn() };
            timers.push(timer);
            return timer;
        }),
    } as unknown as RootClock;
    Object.assign(enemy, {
        alive: true,
        banes,
        base_stats: { speed: 100 },
        stats: { speed: 100 },
        body: { setMaxVelocity: vi.fn(), checkCollision: { none: false } },
        monster: { anims: { pause: vi.fn(), resume: vi.fn() }, death: vi.fn() },
    });
    banes.calculate([...children]);
    return { enemy, children, time, timers };
}

describe("Enemy control-state queries", () => {
    it("reports no control state on a fresh enemy", () => {
        const { enemy } = makeEnemy();
        expect(enemy.isRooted()).toBe(false);
        expect(enemy.isStunned()).toBe(false);
        expect(enemy.isFrozen()).toBe(false);
        expect(enemy.isSlowed()).toBe(false);
    });

    it("reads rooted from the shared root helper", () => {
        const { enemy, time } = makeEnemy();
        const source = {};
        rootEnemy(enemy, source, time, 2);
        expect(enemy.isRooted()).toBe(true);
        enemy.roots?.release(source);
        expect(enemy.isRooted()).toBe(false);
    });

    it("reads stunned, frozen and slowed from banes by tag", () => {
        const { enemy } = makeEnemy([
            bane({ name: "any-freeze", frozen: true }),
            bane({ name: "any-slow", kind: "slow" }),
        ]);
        expect(enemy.isFrozen()).toBe(true);
        expect(enemy.isStunned()).toBe(true);
        expect(enemy.isSlowed()).toBe(true);
        expect(enemy.isRooted()).toBe(false);
    });

    it("consumeSlow and endFrozen end only their own state", () => {
        const { enemy, children } = makeEnemy([
            bane({ name: "freeze", frozen: true }),
            bane({ name: "stomp", stun: true }),
            bane({ name: "chill", cc: "slow" }),
        ]);

        enemy.consumeSlow();
        expect(enemy.isSlowed()).toBe(false);
        expect(enemy.isFrozen()).toBe(true);

        enemy.endFrozen();
        expect(enemy.isFrozen()).toBe(false);
        expect(enemy.isStunned()).toBe(true);
        expect([...children].map((effect) => effect.name)).toEqual(["stomp"]);
    });
});

describe("Enemy control-state lifecycle", () => {
    it("clears its roots and their timers on death without freeing the corpse", () => {
        const { enemy, time, timers } = makeEnemy();
        Object.assign(enemy, {
            scene: {
                events: { emit: vi.fn(), off: vi.fn() },
                physics: { world: { disable: vi.fn() } },
                enemies: { remove: vi.fn() },
                active_enemies: { remove: vi.fn() },
            },
            setDepth: vi.fn(),
            deselect: vi.fn(),
            health: { remove: vi.fn(), getValue: vi.fn(() => 0) },
            decompose: vi.fn(),
            dropLoot: vi.fn(),
            minion: true,
        });
        enemy.banes.clearDots = vi.fn();
        rootEnemy(enemy, {}, time, 3);
        rootEnemy(enemy, {}, time, 4);

        enemy.death();

        expect(enemy.isRooted()).toBe(false);
        timers.forEach((timer) => expect(timer.remove).toHaveBeenCalledOnce());
        expect(enemy.monster.anims.resume).not.toHaveBeenCalled();
    });

    it("releases root timers in cleanup(), idempotently (DESTROY and SHUTDOWN)", () => {
        const { enemy, time, timers } = makeEnemy();
        Object.assign(enemy, {
            abilities: [],
            scene_events: { off: vi.fn() },
        });
        enemy.banes.clearDots = vi.fn();
        rootEnemy(enemy, {}, time, 3);

        enemy.cleanup();
        enemy.cleanup();

        expect(timers[0].remove).toHaveBeenCalledOnce();
        expect(enemy.isRooted()).toBe(false);
    });

    it("cleanup() is safe on an enemy that was never rooted", () => {
        const { enemy } = makeEnemy();
        Object.assign(enemy, { abilities: [], scene_events: { off: vi.fn() } });
        enemy.banes.clearDots = vi.fn();
        expect(() => enemy.cleanup()).not.toThrow();
        expect(enemy.roots).toBeUndefined();
    });
});
