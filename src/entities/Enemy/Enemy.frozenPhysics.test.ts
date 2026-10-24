import { describe, it, expect, vi } from "vitest";
import Enemy from "./Enemy";
import Player from "@entities/Player/Player";
import Banes from "@entities/UI/Banes";
import type { StatusEffect } from "@entities/UI/StatusEffects";

// Petrify makes the frozen enemy immovable and restores the body's own flag
// afterwards. Constructor-free fakes on the real Enemy/Banes/Player prototypes.

vi.mock("@services/sfx", () => ({ playSfx: vi.fn(() => true) }));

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
