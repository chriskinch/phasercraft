import { describe, it, expect, vi, beforeEach } from "vitest";
import { Scenes } from "phaser";
import Minion, { MINION_DEFAULTS, MINION_TAG, formationOffset } from "./Minion";
import Projectile from "@entities/Weapons/Projectile";
import type Enemy from "@entities/Enemy/Enemy";

// Minion (#731) at the entity seam: constructor-free fakes on the real
// prototype, with the scene's clock, physics and emitters stubbed.

vi.mock("@entities/Weapons/Projectile", () => ({ default: vi.fn() }));
vi.mock("@services/sfx", () => ({ playSfx: vi.fn(() => true) }));

const ProjectileMock = vi.mocked(Projectile);

type Fn = ReturnType<typeof vi.fn>;

interface FakeEnemy {
    x: number;
    y: number;
    alive: boolean;
    hit: Fn;
}

function makeEnemy(x: number, y: number, alive = true): FakeEnemy {
    return { x, y, alive, hit: vi.fn() };
}

function timer() {
    return { remove: vi.fn() };
}

function makeMinion(overrides: Partial<Record<string, unknown>> = {}) {
    const minion = Object.create(Minion.prototype) as Minion;
    const player = { x: 0, y: 0, body: { velocity: { x: 0, y: 0 } } };
    const scene = {
        player,
        selected: null as FakeEnemy | null,
        active_enemies: { children: new Set<FakeEnemy>() },
        time: { delayedCall: vi.fn(() => timer()) },
        tweens: { add: vi.fn(() => ({ remove: vi.fn() })) },
        physics: { moveToObject: vi.fn(), world: { disable: vi.fn() } },
        events: { emit: vi.fn(), off: vi.fn(), once: vi.fn() },
    };
    const emitted: unknown[][] = [];
    Object.assign(minion, {
        scene,
        scene_events: scene.events,
        x: 0,
        y: 50,
        source: "test-source",
        tags: new Set([MINION_TAG, "test-source"]),
        stats: { damage: 7, health_max: 30, speed: 120, attack_speed: 1.5, range: 30 },
        combat_type: "melee",
        alive: true,
        target: null,
        returning: false,
        attack_ready: true,
        slot: 0,
        trail: { x: 0, y: 1 },
        lifespan_timer: null,
        attack_timer: null,
        fade: null,
        cleaned: false,
        aggro_radius: MINION_DEFAULTS.aggro_radius,
        follow_distance: MINION_DEFAULTS.follow_distance,
        leash_radius: MINION_DEFAULTS.leash_radius,
        teleport_radius: MINION_DEFAULTS.teleport_radius,
        body: { velocity: { x: 0, y: 0 }, setVelocity: vi.fn(), reset: vi.fn() },
        monster: { key: "baby-ghoul", idle: vi.fn(), walk: vi.fn(), death: vi.fn() },
        weapon: { setAngle: vi.fn(), swoosh: vi.fn() },
        health: {
            value: 30,
            adjustValue: vi.fn(function (this: { value: number }, adj: number) {
                this.value = Math.max(0, this.value + adj);
            }),
            getValue: vi.fn(function (this: { value: number }) {
                return this.value;
            }),
            remove: vi.fn(),
            cleanup: vi.fn(),
        },
        emit: vi.fn((...args: unknown[]) => emitted.push(args)),
        destroy: vi.fn(),
        ...overrides,
    });
    return { minion, scene, player, emitted };
}

describe("Minion lifespan", () => {
    it("unlimited duration (null or omitted) sets no lifespan timer", () => {
        const { minion, scene } = makeMinion();
        minion.startLifespan(null);
        minion.startLifespan(undefined);
        expect(scene.time.delayedCall).not.toHaveBeenCalled();
        expect(minion.lifespan_timer).toBeNull();
    });

    it("a timed minion expires on the scene clock and is dismissed", () => {
        const { minion, scene } = makeMinion();
        minion.startLifespan(20);
        expect(scene.time.delayedCall).toHaveBeenCalledWith(20000, minion.expire, [], minion);
        expect(minion.lifespan_timer).not.toBeNull();

        minion.expire();

        expect(minion.lifespan_timer).toBeNull();
        expect(minion.alive).toBe(false);
        expect(minion.destroy).toHaveBeenCalledTimes(1);
    });
});

describe("Minion targeting", () => {
    it("prefers the player's selected enemy", () => {
        const { minion, scene } = makeMinion();
        const near = makeEnemy(0, 60);
        const selected = makeEnemy(0, 150);
        scene.active_enemies.children.add(near);
        scene.selected = selected;
        expect(minion.pickTarget(scene as never)).toBe(selected);
    });

    it("ignores a selection beyond the leash: stays on its trail, no chase/return loop", () => {
        const { minion, scene } = makeMinion();
        const far = makeEnemy(0, MINION_DEFAULTS.leash_radius + 50);
        scene.selected = far;
        expect(minion.pickTarget(scene as never)).toBeNull();

        // Frame after frame it keeps trailing; it never sets off after it.
        for (let frame = 0; frame < 5; frame++) {
            minion.update();
            expect(minion.target).toBeNull();
            expect(minion.returning).toBe(false);
        }
        const calls = scene.physics.moveToObject.mock.calls as unknown[][];
        calls.forEach(([, destination]) => expect(destination).not.toBe(far));
        expect(far.hit).not.toHaveBeenCalled();

        // Falls through to the nearest enemy in sight instead.
        const near = makeEnemy(0, 90);
        scene.active_enemies.children.add(near);
        expect(minion.pickTarget(scene as never)).toBe(near);
    });

    it("else the nearest live enemy within its aggro radius", () => {
        const { minion, scene } = makeMinion();
        const far = makeEnemy(0, 50 + MINION_DEFAULTS.aggro_radius + 1);
        const dead = makeEnemy(0, 55, false);
        const mid = makeEnemy(0, 120);
        const near = makeEnemy(0, 90);
        [far, dead, mid, near].forEach((e) => scene.active_enemies.children.add(e));
        expect(minion.pickTarget(scene as never)).toBe(near);
    });

    it("keeps its current target while alive and in sight", () => {
        const { minion, scene } = makeMinion();
        const current = makeEnemy(0, 150);
        const nearer = makeEnemy(0, 60);
        scene.active_enemies.children.add(nearer);
        minion.target = current as unknown as Enemy;
        expect(minion.pickTarget(scene as never)).toBe(current);
        current.alive = false;
        expect(minion.pickTarget(scene as never)).toBe(nearer);
    });

    it("has no target with no enemy in sight", () => {
        const { minion, scene } = makeMinion();
        scene.active_enemies.children.add(makeEnemy(0, 1000));
        expect(minion.pickTarget(scene as never)).toBeNull();
    });
});

describe("Minion movement", () => {
    it("trails behind the moving player", () => {
        const { minion, scene, player } = makeMinion();
        player.body.velocity = { x: 100, y: 0 };
        minion.update();
        // Moving right: the trailing point is follow_distance to their left.
        expect(minion.trail.x).toBe(-1);
        expect(minion.trail.y).toBeCloseTo(0);
        expect(scene.physics.moveToObject).toHaveBeenCalledWith(
            minion,
            { x: -MINION_DEFAULTS.follow_distance, y: expect.closeTo(0, 6) },
            120
        );
    });

    it("stands still once at its trailing point", () => {
        const { minion, scene } = makeMinion({ x: 0, y: MINION_DEFAULTS.follow_distance });
        minion.update();
        expect(scene.physics.moveToObject).not.toHaveBeenCalled();
        expect(minion.body.setVelocity).toHaveBeenCalledWith(0, 0);
        expect(minion.monster.idle).toHaveBeenCalled();
    });

    it("leashed: drops its target and runs back until within half the leash", () => {
        const { minion, scene } = makeMinion({ y: MINION_DEFAULTS.leash_radius + 10 });
        scene.active_enemies.children.add(makeEnemy(0, MINION_DEFAULTS.leash_radius + 20));
        minion.update();
        expect(minion.returning).toBe(true);
        expect(minion.target).toBeNull();
        expect(scene.physics.moveToObject).toHaveBeenCalled();

        // Still beyond half the leash: keeps returning, enemy ignored.
        minion.y = MINION_DEFAULTS.leash_radius / 2 + 10;
        scene.active_enemies.children.add(makeEnemy(0, minion.y + 5));
        minion.update();
        expect(minion.returning).toBe(true);
        expect(minion.target).toBeNull();

        minion.y = MINION_DEFAULTS.leash_radius / 2 - 10;
        minion.update();
        expect(minion.returning).toBe(false);
        expect(minion.target).not.toBeNull();
    });

    it("left far behind: reappears behind the player", () => {
        const { minion } = makeMinion({ y: MINION_DEFAULTS.teleport_radius + 1 });
        minion.update();
        expect(minion.body.reset).toHaveBeenCalledWith(
            expect.closeTo(0, 6),
            MINION_DEFAULTS.follow_distance
        );
    });

    it("does nothing once dead", () => {
        const { minion, scene } = makeMinion({ alive: false });
        minion.update();
        expect(scene.physics.moveToObject).not.toHaveBeenCalled();
    });

    it("fans further minions out to alternating sides", () => {
        expect(formationOffset(0)).toBe(0);
        expect(formationOffset(1)).toBeGreaterThan(0);
        expect(formationOffset(2)).toBe(-formationOffset(1));
        expect(formationOffset(3)).toBeGreaterThan(formationOffset(1));
    });
});

describe("Minion combat", () => {
    beforeEach(() => ProjectileMock.mockClear());

    it("closes in on a target out of reach", () => {
        const { minion, scene } = makeMinion();
        const enemy = makeEnemy(0, 150);
        minion.engage(enemy as unknown as Enemy);
        expect(scene.physics.moveToObject).toHaveBeenCalledWith(minion, enemy, 120);
        expect(enemy.hit).not.toHaveBeenCalled();
    });

    it("in reach: stops, swings, hits, applies on-hit, then waits attack_speed", () => {
        const onHit = vi.fn();
        const { minion, scene } = makeMinion({ onHit });
        const enemy = makeEnemy(0, 70);
        minion.engage(enemy as unknown as Enemy);

        expect(minion.body.setVelocity).toHaveBeenCalledWith(0, 0);
        expect(minion.weapon.swoosh).toHaveBeenCalled();
        expect(enemy.hit).toHaveBeenCalledWith({ power: 7 });
        expect(onHit).toHaveBeenCalledWith(enemy, minion);
        expect(minion.attack_ready).toBe(false);
        expect(scene.time.delayedCall).toHaveBeenCalledWith(1500, minion.attackReady, [], minion);

        minion.engage(enemy as unknown as Enemy);
        expect(enemy.hit).toHaveBeenCalledTimes(1);

        minion.attackReady();
        expect(minion.attack_ready).toBe(true);
        expect(minion.attack_timer).toBeNull();
    });

    it("ranged fires a homing projectile; the hit lands on impact", () => {
        const { minion } = makeMinion({
            combat_type: "ranged",
            projectile: { key: "bolt", speed: 300 },
        });
        const enemy = makeEnemy(0, 70);
        minion.attack(enemy as unknown as Enemy);
        expect(ProjectileMock).toHaveBeenCalledTimes(1);
        const opts = ProjectileMock.mock.calls[0][0];
        expect(opts.target).toBe(enemy);
        expect(enemy.hit).not.toHaveBeenCalled();
        opts.onImpact(enemy);
        expect(enemy.hit).toHaveBeenCalledWith({ power: 7 });
    });

    it("takes damage and dies at 0 health", () => {
        const { minion, scene, emitted } = makeMinion();
        minion.hit(10);
        expect(minion.health.adjustValue).toHaveBeenCalledWith(-10, "physical");
        expect(minion.alive).toBe(true);

        const lifespan = timer();
        const attack = timer();
        minion.lifespan_timer = lifespan as never;
        minion.attack_timer = attack as never;
        minion.hit(25);

        expect(minion.alive).toBe(false);
        expect(lifespan.remove).toHaveBeenCalled();
        expect(attack.remove).toHaveBeenCalled();
        expect(minion.monster.death).toHaveBeenCalled();
        expect(scene.physics.world.disable).toHaveBeenCalledWith(minion);
        expect(emitted).toContainEqual(["minion:dead", minion]);
        expect(scene.events.emit).toHaveBeenCalledWith("minion:dead", minion);
        expect(scene.tweens.add).toHaveBeenCalledTimes(1);

        // Already dead: further hits and deaths are no-ops.
        minion.hit(5);
        minion.die();
        expect(minion.health.adjustValue).toHaveBeenCalledTimes(2);
        expect(scene.tweens.add).toHaveBeenCalledTimes(1);
    });

    it("carries its tags", () => {
        const { minion } = makeMinion();
        expect(minion.hasTag(MINION_TAG)).toBe(true);
        expect(minion.hasTag("test-source")).toBe(true);
        expect(minion.hasTag("turret")).toBe(false);
    });
});

describe("Minion.cleanup", () => {
    it("releases timers, the fade tween, its health and the SHUTDOWN listener; idempotent", () => {
        const { minion, scene } = makeMinion();
        const lifespan = timer();
        const attack = timer();
        const fade = { remove: vi.fn() };
        Object.assign(minion, { lifespan_timer: lifespan, attack_timer: attack, fade });

        minion.cleanup();
        minion.cleanup();

        expect(lifespan.remove).toHaveBeenCalledTimes(1);
        expect(attack.remove).toHaveBeenCalledTimes(1);
        expect(fade.remove).toHaveBeenCalledTimes(1);
        expect(minion.health.cleanup).toHaveBeenCalledTimes(1);
        expect(scene.events.off).toHaveBeenCalledTimes(1);
        expect(scene.events.off).toHaveBeenCalledWith(
            Scenes.Events.SHUTDOWN,
            minion.cleanup,
            minion
        );
        expect(minion.lifespan_timer).toBeNull();
        expect(minion.attack_timer).toBeNull();
        expect(minion.alive).toBe(false);
    });
});
