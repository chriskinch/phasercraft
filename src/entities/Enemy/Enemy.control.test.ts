import { describe, it, expect, vi } from "vitest";
import Enemy from "./Enemy";
import Banes from "@entities/UI/Banes";
import type { StatusEffect } from "@entities/UI/StatusEffects";
import { rootEnemy } from "./EnemyRoots";
import type { RootClock } from "./EnemyRoots";
import Player from "@entities/Player/Player";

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

        expect(timers[0]!.remove).toHaveBeenCalledOnce();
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

describe("frozenPhysics", () => {
    const freeze = {
        name: "petrify",
        duration: 4,
        value: {},
        frozen: true,
        stun: true,
    } as StatusEffect;
    const stomp = { name: "stomp", duration: 1, value: {}, stun: true } as StatusEffect;

    function makeEnemy(immovable = false) {
        const enemy = Object.create(Enemy.prototype) as Enemy;
        const banes = Object.create(Banes.prototype) as Banes;
        const children = new Set<StatusEffect>();
        Object.assign(banes, {
            entity: enemy,
            timers: {},
            getChildren: () => [...children],
            remove: (e: StatusEffect) => children.delete(e),
        });
        Object.assign(enemy, {
            alive: true,
            banes,
            base_stats: { speed: 100 },
            stats: { speed: 100 },
            body: { immovable },
        });
        const apply = (e: StatusEffect) => {
            children.add(e);
            banes.calculate([...children]);
        };
        const expire = (e: StatusEffect) => banes.removeEffect(e);
        return { enemy, banes, apply, expire };
    }

    describe("Enemy frozen physics", () => {
        it("is immovable while frozen and restores a movable body on expiry", () => {
            const { enemy, apply, expire } = makeEnemy(false);
            apply(freeze);
            expect(enemy.body.immovable).toBe(true);
            expire(freeze);
            expect(enemy.body.immovable).toBe(false);
        });

        it("restores a body that was already immovable to immovable", () => {
            const { enemy, apply, expire } = makeEnemy(true);
            apply(freeze);
            expire(freeze);
            expect(enemy.body.immovable).toBe(true);
        });

        it("a refresh does not overwrite the saved flag", () => {
            const { enemy, apply, expire } = makeEnemy(false);
            apply(freeze);
            apply(freeze);
            apply(stomp);
            expect(enemy.body.immovable).toBe(true);
            expire(freeze);
            expect(enemy.body.immovable).toBe(false);
        });

        it("a plain stun does not make the enemy immovable", () => {
            const { enemy, apply } = makeEnemy(false);
            apply(stomp);
            expect(enemy.body.immovable).toBe(false);
        });

        it("endFrozen restores the body", () => {
            const { enemy, apply } = makeEnemy(false);
            apply(freeze);
            enemy.endFrozen();
            expect(enemy.body.immovable).toBe(false);
        });

        it("death and cleanup release it, idempotently", () => {
            const dead = makeEnemy(false);
            dead.apply(freeze);
            dead.enemy.alive = false;
            dead.enemy.syncFrozenPhysics();
            expect(dead.enemy.body.immovable).toBe(false);

            const swept = makeEnemy(false);
            swept.apply(freeze);
            swept.enemy.syncFrozenPhysics(true);
            swept.enemy.syncFrozenPhysics(true);
            expect(swept.enemy.body.immovable).toBe(false);
            swept.enemy.body.immovable = true; // changed later by someone else
            swept.enemy.syncFrozenPhysics(true);
            expect(swept.enemy.body.immovable).toBe(true);
        });

        it("tolerates a destroyed body", () => {
            const { enemy } = makeEnemy();
            (enemy as unknown as { body?: unknown }).body = undefined;
            expect(() => enemy.syncFrozenPhysics(true)).not.toThrow();
        });
    });

    describe("Player knockback on a frozen enemy", () => {
        const hit = (frozen: boolean) => {
            const player = Object.create(Player.prototype) as Player;
            const setVelocity = vi.fn();
            const pos = (x: number, y: number) => ({
                x,
                y,
                clone: () => ({
                    x,
                    y,
                    subtract: (p: { x: number; y: number }) => ({ x: x - p.x, y: y - p.y }),
                }),
            });
            Object.assign(player, {
                stats: { knockback: 100 },
                weapon: { setAngle: vi.fn() },
                body: { position: pos(0, 0) },
            });
            const target = {
                body: { position: pos(10, 0), setVelocity },
                isFrozen: () => frozen,
            } as unknown as Enemy;
            player.positionWeapon(target);
            return setVelocity;
        };

        it("knocks back a normal enemy", () => {
            expect(hit(false)).toHaveBeenCalled();
        });

        it("does not knock back a frozen enemy", () => {
            expect(hit(true)).not.toHaveBeenCalled();
        });
    });
});
