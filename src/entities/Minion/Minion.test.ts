import { describe, it, expect, vi, beforeEach } from "vitest";
import { Scenes } from "phaser";
import Minion, {
    DEATH_FADE_MS,
    DEATH_FALLBACK_MARGIN_MS,
    DEATH_FALLBACK_MS,
    DEATH_HOLD_MS,
    MINION_DEFAULTS,
    MINION_TAG,
    formationSlot,
    minimumSpacing,
} from "./Minion";
import TimedBanes from "@entities/UI/TimedBanes";
import Projectile from "@entities/Weapons/Projectile";
import type Enemy from "@entities/Enemy/Enemy";

// Minion (#731) at the entity seam: constructor-free fakes on the real
// prototype, with the scene's clock, physics and emitters stubbed.

vi.mock("@entities/Weapons/Projectile", () => ({ default: vi.fn() }));
vi.mock("@services/sfx", () => ({ playSfx: vi.fn(() => true) }));

// The route follower at its seam: tests set where it heads and whether it moves.
interface FakePath {
    entity: unknown;
    target?: { x: number; y: number };
    request: Fn;
    follow: Fn;
    cancel: Fn;
    cleanup: Fn;
}
const paths = vi.hoisted(() => [] as FakePath[]);
vi.mock("@entities/MovementPath", () => ({
    default: class {
        target?: { x: number; y: number };
        request = vi.fn();
        follow = vi.fn(() => true);
        cancel = vi.fn();
        cleanup = vi.fn();
        constructor(public entity: unknown) {
            paths.push(this as unknown as FakePath);
        }
    },
}));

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
        time: {
            now: 0,
            delayedCall: vi.fn(
                (delay: number, cb: () => void, args: unknown[] = [], scope?: unknown) => ({
                    ...timer(),
                    // As if none of it has elapsed yet; a test overrides it.
                    getRemaining: vi.fn(() => delay),
                    fire: () => cb.apply(scope, args as []),
                })
            ),
            addEvent: vi.fn((config: { callback: () => void }) => ({ ...timer(), config })),
        },
        tweens: { add: vi.fn(() => ({ remove: vi.fn() })) },
        physics: { moveToObject: vi.fn(), world: { disable: vi.fn() } },
        events: { emit: vi.fn(), off: vi.fn(), once: vi.fn() },
    };
    const emitted: unknown[][] = [];
    const monsterListeners: { event: string; fn: () => void; context: unknown }[] = [];
    Object.assign(minion, {
        scene,
        scene_events: scene.events,
        x: 0,
        y: 50,
        source: "test-source",
        tags: new Set([MINION_TAG, "test-source"]),
        stats: { attack_power: 7, health_max: 30, speed: 120, attack_speed: 1.5, range: 30 },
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
        stuck_ms: MINION_DEFAULTS.stuck_ms,
        spacing: 0,
        stalled_ms: 0,
        last_position: null,
        mode: "aggressive",
        focused: null,
        provoker: null,
        body: { velocity: { x: 0, y: 0 }, setVelocity: vi.fn(), reset: vi.fn() },
        monster: {
            key: "baby-ghoul",
            idle: vi.fn(),
            walk: vi.fn(),
            death: vi.fn(),
            // As after Monster.death(): the death animation is playing.
            anims: {
                isPlaying: true,
                currentAnim: { key: "baby-ghoul-death", duration: 600 },
            },
            once: vi.fn((event: string, fn: () => void, context: unknown) =>
                monsterListeners.push({ event, fn, context })
            ),
            off: vi.fn(),
        },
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
    // Real timed banes on the fake scene clock.
    const banes = new TimedBanes<Minion>(scene as never, minion);
    Object.assign(minion, { banes });
    // The death animation reaching its last frame (ANIMATION_COMPLETE_KEY).
    const completeDeath = () => {
        const listener = monsterListeners.shift();
        listener?.fn.call(listener.context);
        return listener;
    };
    // The newest scene-clock delayed call, fired by hand.
    const fireLastDelayed = () => {
        const results = scene.time.delayedCall.mock.results;
        (results[results.length - 1]!.value as { fire: () => void }).fire();
    };
    return { minion, scene, player, emitted, completeDeath, fireLastDelayed };
}

describe("Minion lifespan", () => {
    it("extendLifespan restarts the timer at what was left plus the extension", () => {
        const { minion, scene } = makeMinion();
        minion.startLifespan(20);
        const first = minion.lifespan_timer as unknown as { remove: Fn; getRemaining: Fn };
        first.getRemaining.mockReturnValue(5000);

        minion.extendLifespan(0.25);

        expect(first.remove).toHaveBeenCalledWith(false);
        expect(scene.time.delayedCall).toHaveBeenLastCalledWith(5250, minion.expire, [], minion);
        expect(minion.lifespan_timer).not.toBe(first);
        // Extensions add up.
        minion.extendLifespan(0.25);
        expect(scene.time.delayedCall).toHaveBeenLastCalledWith(5500, minion.expire, [], minion);
    });

    it("extendLifespan leaves an unlimited, gone or zero-extended minion alone", () => {
        const { minion, scene } = makeMinion();
        minion.startLifespan(null);
        minion.extendLifespan(0.25);
        expect(scene.time.delayedCall).not.toHaveBeenCalled();
        expect(minion.lifespan_timer).toBeNull();

        minion.startLifespan(20);
        minion.extendLifespan(0);
        expect(scene.time.delayedCall).toHaveBeenCalledTimes(1);

        minion.expire();
        const calls = scene.time.delayedCall.mock.calls.length;
        minion.extendLifespan(0.25);
        expect(scene.time.delayedCall).toHaveBeenCalledTimes(calls);
        expect(minion.lifespan_timer).toBeNull();
    });

    it("unlimited duration (null or omitted) sets no lifespan timer", () => {
        const { minion, scene } = makeMinion();
        minion.startLifespan(null);
        minion.startLifespan(undefined);
        expect(scene.time.delayedCall).not.toHaveBeenCalled();
        expect(minion.lifespan_timer).toBeNull();
    });

    it("a timed minion expires on the scene clock with the death animation", () => {
        const { minion, scene, emitted, completeDeath, fireLastDelayed } = makeMinion();
        minion.startLifespan(20);
        expect(scene.time.delayedCall).toHaveBeenCalledWith(20000, minion.expire, [], minion);
        expect(minion.lifespan_timer).not.toBeNull();

        minion.expire();

        expect(minion.lifespan_timer).toBeNull();
        expect(minion.alive).toBe(false);
        expect(minion.monster.death).toHaveBeenCalledTimes(1);
        expect(scene.physics.world.disable).toHaveBeenCalledWith(minion);
        expect(emitted).toContainEqual(["minion:dead", minion, "expired"]);
        // The animation plays to its end, holds, then fades; destroyed after.
        expect(scene.tweens.add).not.toHaveBeenCalled();
        const listener = completeDeath();
        expect(listener?.event).toBe("animationcomplete-baby-ghoul-death");
        expect(scene.time.delayedCall).toHaveBeenLastCalledWith(
            DEATH_HOLD_MS,
            minion.fadeOut,
            [],
            minion
        );
        expect(scene.tweens.add).not.toHaveBeenCalled();
        fireLastDelayed();
        expect(minion.destroy).not.toHaveBeenCalled();
        const fade = scene.tweens.add.mock.calls[0] as unknown as [
            { duration: number; onComplete: () => void },
        ];
        expect(fade[0].duration).toBe(DEATH_FADE_MS);
        fade[0].onComplete();
        expect(minion.destroy).toHaveBeenCalledTimes(1);
    });

    it("replaced at the cap: the same death path", () => {
        const { minion, scene } = makeMinion();
        minion.dismiss();
        minion.dismiss();
        expect(minion.alive).toBe(false);
        expect(minion.monster.death).toHaveBeenCalledTimes(1);
        expect(scene.events.emit).toHaveBeenCalledWith("minion:dead", minion, "replaced");
        expect(minion.monster.once).toHaveBeenCalledTimes(1);
    });

    it("the fade waits for the death animation to finish plus the hold", () => {
        const { minion, scene, completeDeath, fireLastDelayed } = makeMinion();
        minion.die();
        // Only the fallback is pending: animation length + margin.
        expect(scene.time.delayedCall).toHaveBeenCalledTimes(1);
        expect(scene.time.delayedCall).toHaveBeenCalledWith(
            600 + DEATH_FALLBACK_MARGIN_MS,
            minion.holdCorpse,
            [],
            minion
        );
        const fallback = scene.time.delayedCall.mock.results[0]!.value as { remove: Fn };
        expect(scene.tweens.add).not.toHaveBeenCalled();
        completeDeath();
        // Completion wins: the fallback is cancelled.
        expect(fallback.remove).toHaveBeenCalled();
        expect(minion.death_timer).toBeNull();
        expect(scene.tweens.add).not.toHaveBeenCalled();
        expect(minion.hold_timer).not.toBeNull();
        fireLastDelayed();
        expect(minion.hold_timer).toBeNull();
        expect(scene.tweens.add).toHaveBeenCalledWith(
            expect.objectContaining({ targets: minion, alpha: 0, duration: DEATH_FADE_MS })
        );
    });

    it("with no death animation playing, holds straight away", () => {
        const { minion, scene } = makeMinion();
        Object.assign(minion.monster, { anims: { isPlaying: false } });
        minion.die();
        expect(minion.monster.once).not.toHaveBeenCalled();
        expect(scene.time.delayedCall).toHaveBeenCalledWith(
            DEATH_HOLD_MS,
            minion.fadeOut,
            [],
            minion
        );
    });

    it("an animation that never completes still fades, after the fallback", () => {
        const { minion, scene, fireLastDelayed } = makeMinion();
        minion.die();
        fireLastDelayed(); // the fallback
        expect(minion.monster.off).toHaveBeenCalledWith(
            "animationcomplete-baby-ghoul-death",
            minion.holdCorpse,
            minion
        );
        expect(scene.time.delayedCall).toHaveBeenLastCalledWith(
            DEATH_HOLD_MS,
            minion.fadeOut,
            [],
            minion
        );
        fireLastDelayed(); // the hold
        expect(scene.tweens.add).toHaveBeenCalledTimes(1);
        // A late completion after all that changes nothing.
        minion.holdCorpse();
        expect(scene.time.delayedCall).toHaveBeenCalledTimes(2);
        expect(scene.tweens.add).toHaveBeenCalledTimes(1);
    });

    it("falls back after DEATH_FALLBACK_MS when the animation's length is unknown", () => {
        const { minion, scene } = makeMinion();
        Object.assign(minion.monster, {
            anims: { isPlaying: true, currentAnim: { key: "baby-ghoul-death" } },
        });
        minion.die();
        expect(scene.time.delayedCall).toHaveBeenCalledWith(
            DEATH_FALLBACK_MS,
            minion.holdCorpse,
            [],
            minion
        );
    });

    it("cleanup during the hold releases it: no fade, no throw, idempotent", () => {
        const { minion, scene, completeDeath } = makeMinion();
        minion.die();
        completeDeath();
        const hold = scene.time.delayedCall.mock.results[1]!.value as {
            remove: Fn;
            fire: () => void;
        };
        minion.cleanup();
        minion.cleanup();
        expect(hold.remove).toHaveBeenCalledTimes(1);
        expect(minion.hold_timer).toBeNull();
        // Even if the clock still fired it, nothing would fade.
        expect(() => hold.fire()).not.toThrow();
        expect(scene.tweens.add).not.toHaveBeenCalled();
    });

    it("cleanup while the animation still plays drops the listener and the fallback", () => {
        const { minion, scene } = makeMinion();
        minion.die();
        const fallback = scene.time.delayedCall.mock.results[0]!.value as { remove: Fn };
        minion.cleanup();
        minion.cleanup();
        expect(fallback.remove).toHaveBeenCalledTimes(1);
        expect(minion.death_timer).toBeNull();
        expect(minion.monster.off).toHaveBeenCalledWith(
            "animationcomplete-baby-ghoul-death",
            minion.holdCorpse,
            minion
        );
        // A late completion does nothing either.
        minion.holdCorpse();
        expect(scene.time.delayedCall).toHaveBeenCalledTimes(1);
    });
});

describe("Minion targeting", () => {
    it.each([
        [275, true],
        [276, false],
    ] as const)("auto-acquires an enemy at %i px: %s", (distance, acquired) => {
        const { minion, scene } = makeMinion({ y: 0 });
        const enemy = makeEnemy(0, distance);
        scene.active_enemies.children.add(enemy);
        expect(minion.pickTarget(scene as never)).toBe(acquired ? enemy : null);
    });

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

    it("ignores enemies beyond the leash of the player, however near the minion", () => {
        const { minion, scene } = makeMinion({ y: MINION_DEFAULTS.leash_radius - 20 });
        // 60 px from the minion, but past the leash from the player.
        const past = makeEnemy(0, MINION_DEFAULTS.leash_radius + 40);
        scene.active_enemies.children.add(past);
        expect(minion.pickTarget(scene as never)).toBeNull();
        // Its current target too, once the target strays past the leash.
        minion.target = past as unknown as Enemy;
        expect(minion.pickTarget(scene as never)).toBeNull();
        const inside = makeEnemy(0, MINION_DEFAULTS.leash_radius - 60);
        scene.active_enemies.children.add(inside);
        expect(minion.pickTarget(scene as never)).toBe(inside);
    });

    it("has no target with no enemy in sight", () => {
        const { minion, scene } = makeMinion();
        scene.active_enemies.children.add(makeEnemy(0, 1000));
        expect(minion.pickTarget(scene as never)).toBeNull();
    });
});

describe("Minion modes and focus", () => {
    it("defend: accepts distant commands, clears at its leash, and returns without reacquiring", () => {
        const { minion, scene } = makeMinion({ mode: "defend" });
        const target = makeEnemy(0, 1000) as unknown as Enemy;
        minion.focus(target);
        minion.update();
        expect(minion.target).toBe(target);
        expect(scene.physics.moveToObject).toHaveBeenLastCalledWith(minion, target, 120);
        minion.y = 299;
        minion.update();
        expect(minion.target).toBe(target);
        minion.y = 300;
        minion.update();
        expect(minion.returning).toBe(true);
        expect(minion.target).toBeNull();
        expect(minion.focused).toBeNull();
        expect(minion.provoker).toBeNull();
        minion.hit(1, target);
        minion.onPlayerAttacked(1, "melee", target);
        minion.y = 151;
        minion.update();
        expect(minion.returning).toBe(true);
        minion.y = 150;
        minion.update();
        expect(minion.returning).toBe(false);
        expect(minion.target).toBeNull();
        minion.update();
        expect(minion.target).toBeNull();
    });

    it("defend: responds to hits on itself but keeps a living target through self/player hits", () => {
        const { minion } = makeMinion({ mode: "defend" });
        const first = makeEnemy(0, 150) as unknown as Enemy;
        const second = makeEnemy(0, 100) as unknown as Enemy;
        minion.hit(1, first);
        minion.hit(1, second);
        minion.update();
        expect(minion.target).toBe(first);
        minion.takeDamage(1, "magic", second);
        minion.onPlayerAttacked(1, "melee", second);
        minion.update();
        expect(minion.target).toBe(first);
        first.alive = false;
        minion.takeDamage(1, "magic", second);
        minion.update();
        expect(minion.target).toBe(second);
    });

    it("defend: a pending command wins over hits before the next update", () => {
        const { minion } = makeMinion({ mode: "defend" });
        const command = makeEnemy(0, 500) as unknown as Enemy;
        const attacker = makeEnemy(0, 150) as unknown as Enemy;
        minion.focus(command);
        minion.hit(1, attacker);
        minion.onPlayerAttacked(1, "melee", attacker);
        expect(minion.provoker).toBeNull();
        minion.update();
        expect(minion.target).toBe(command);
    });

    it("aggressive minions retain their existing target selection after self hits", () => {
        const { minion } = makeMinion();
        minion.hit(1, makeEnemy(0, 150) as unknown as Enemy);
        expect(minion.provoker).toBeNull();
    });

    it("defend: ignores enemies in sight and the player's selection", () => {
        const { minion, scene } = makeMinion({ mode: "defend" });
        scene.active_enemies.children.add(makeEnemy(0, 60));
        scene.selected = makeEnemy(0, 80);
        expect(minion.pickTarget(scene as never)).toBeNull();
    });

    it("defend: takes the next enemy to attack the player, and keeps it", () => {
        const { minion, scene } = makeMinion({ mode: "defend" });
        const first = makeEnemy(0, 150);
        const second = makeEnemy(0, 60);
        minion.onPlayerAttacked(30, "melee", first as unknown as Enemy);
        minion.onPlayerAttacked(30, "melee", second as unknown as Enemy);
        minion.update();
        expect(minion.target).toBe(first);

        // Engaged: later attackers on the player don't pull it away.
        minion.onPlayerAttacked(30, "melee", second as unknown as Enemy);
        minion.update();
        expect(minion.target).toBe(first);
        expect(minion.provoker).toBeNull();

        // Its target dies: idle again, until the next attacker.
        first.alive = false;
        minion.update();
        expect(minion.target).toBeNull();
        minion.onPlayerAttacked(30, "ranged", second as unknown as Enemy);
        minion.update();
        expect(minion.target).toBe(second);
        expect(scene.active_enemies.children.size).toBe(0);
    });

    it("defend: keeps an attacker beyond the leash until the minion reaches it", () => {
        const { minion, scene } = makeMinion({ mode: "defend" });
        const attacker = makeEnemy(0, 150);
        minion.onPlayerAttacked(30, "melee", attacker as unknown as Enemy);
        minion.update();
        expect(minion.target).toBe(attacker);
        attacker.y = MINION_DEFAULTS.leash_radius + 10;
        expect(minion.pickTarget(scene as never)).toBe(attacker);
        minion.y = MINION_DEFAULTS.leash_radius;
        minion.update();
        expect(minion.returning).toBe(true);
        expect(minion.target).toBeNull();
    });

    it("defend: a dead attacker or a dead minion is not remembered", () => {
        const { minion } = makeMinion({ mode: "defend" });
        minion.onPlayerAttacked(30, "melee", makeEnemy(0, 100, false) as unknown as Enemy);
        expect(minion.provoker).toBeNull();
        minion.alive = false;
        minion.onPlayerAttacked(30, "melee", makeEnemy(0, 100) as unknown as Enemy);
        expect(minion.provoker).toBeNull();
    });

    it("focus overrides either mode until the target dies or strays", () => {
        for (const mode of ["aggressive", "defend"] as const) {
            const { minion, scene } = makeMinion({ mode });
            const near = makeEnemy(0, 60);
            scene.active_enemies.children.add(near);
            const forced = makeEnemy(0, 250);
            minion.focus(forced as unknown as Enemy);
            expect(minion.pickTarget(scene as never)).toBe(forced);
            forced.y = MINION_DEFAULTS.leash_radius + 10;
            minion.pickTarget(scene as never);
            expect(minion.focused).toBe(mode === "defend" ? forced : null);
            minion.focus(makeEnemy(0, 100, false) as unknown as Enemy);
            minion.pickTarget(scene as never);
            expect(minion.focused).toBeNull();
        }
    });

    it("dying releases the defend listener and forgets targets", () => {
        const { minion, scene } = makeMinion({ mode: "defend" });
        minion.focus(makeEnemy(0, 100) as unknown as Enemy);
        minion.die();
        expect(minion.focused).toBeNull();
        expect(scene.events.off).toHaveBeenCalledWith(
            "enemy:attack",
            minion.onPlayerAttacked,
            minion
        );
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

    it("snagged with no headway for stuck_ms: reappears behind the player", () => {
        const { minion, scene } = makeMinion({ x: 0, y: 200 });
        // Pushing towards its trail point but never moving (a tree in the way).
        for (let elapsed = 0; elapsed < MINION_DEFAULTS.stuck_ms; elapsed += 100) {
            expect(minion.body.reset).not.toHaveBeenCalled();
            minion.update(0, 100);
        }
        minion.update(0, 100);
        expect(minion.body.reset).toHaveBeenCalledWith(
            expect.closeTo(0, 6),
            MINION_DEFAULTS.follow_distance
        );
        expect(minion.stalled_ms).toBe(0);
        expect(scene.physics.moveToObject.mock.calls.length).toBeGreaterThan(0);
    });

    it.each([false, true])(
        "stuck defender keeps its living target and command (focused=%s)",
        (focused) => {
            const { minion } = makeMinion({ mode: "defend", y: 200 });
            const target = makeEnemy(0, 260) as unknown as Enemy;
            const other = makeEnemy(0, 100) as unknown as Enemy;
            if (focused) minion.focus(target);
            else minion.onPlayerAttacked(1, "melee", target);
            minion.update(0, 100);
            minion.update(0, MINION_DEFAULTS.stuck_ms);
            expect(minion.body.reset).toHaveBeenCalledOnce();
            expect(minion.target).toBe(target);
            expect(minion.focused).toBe(focused ? target : null);
            minion.hit(1, other);
            minion.onPlayerAttacked(1, "melee", other);
            minion.update();
            expect(minion.target).toBe(target);
            expect(minion.provoker).toBeNull();
        }
    );

    it("distance emergency clears a defender's target, command and provoker", () => {
        const target = makeEnemy(0, 260) as unknown as Enemy;
        const { minion } = makeMinion({
            mode: "defend",
            y: MINION_DEFAULTS.teleport_radius + 1,
            target,
            focused: target,
            provoker: target,
        });
        minion.update();
        expect(minion.body.reset).toHaveBeenCalledOnce();
        expect(minion.target).toBeNull();
        expect(minion.focused).toBeNull();
        expect(minion.provoker).toBeNull();
    });

    it("making headway never counts as stuck", () => {
        const { minion } = makeMinion({ x: 0, y: 200 });
        for (let frame = 0; frame < 20; frame++) {
            minion.update(0, 100);
            // Covers its full speed (120 px/s) towards the player each frame.
            minion.y -= 12 * 0.5;
        }
        expect(minion.body.reset).not.toHaveBeenCalled();
        expect(minion.stalled_ms).toBe(0);
    });

    it("standing still on purpose (arrived, or attacking) resets the stuck clock", () => {
        const { minion } = makeMinion({ x: 0, y: 200 });
        minion.update(0, 1000);
        minion.update(0, 1000);
        expect(minion.stalled_ms).toBe(1000);
        minion.stop();
        expect(minion.stalled_ms).toBe(0);
    });

    it("does nothing once dead", () => {
        const { minion, scene } = makeMinion({ alive: false });
        minion.update();
        expect(scene.physics.moveToObject).not.toHaveBeenCalled();
    });

    it("keeps trailing minions at least a sprite width apart, behind the player", () => {
        // A 2x bestiary sprite (48 px) at the default 40 px follow distance.
        for (const spacing of [24, 48, 72]) {
            const points = Array.from({ length: 8 }, (_, slot) => {
                const { offset, radius } = formationSlot(
                    slot,
                    MINION_DEFAULTS.follow_distance,
                    spacing
                );
                // Never more than 90 degrees round from straight behind.
                expect(Math.abs(offset)).toBeLessThanOrEqual(Math.PI / 2 + 1e-9);
                expect(radius).toBeGreaterThanOrEqual(MINION_DEFAULTS.follow_distance);
                return { x: Math.cos(offset) * radius, y: Math.sin(offset) * radius };
            });
            for (let a = 0; a < points.length; a++) {
                for (let b = a + 1; b < points.length; b++) {
                    const gap = Math.hypot(
                        points[a]!.x - points[b]!.x,
                        points[a]!.y - points[b]!.y
                    );
                    expect(gap).toBeGreaterThanOrEqual(spacing - 1e-6);
                }
            }
        }
        expect(formationSlot(0, 40, 48)).toEqual({ offset: 0, radius: 40 });
    });

    it("stays finite (never hangs) for a zero, negative or NaN spacing or slot", () => {
        for (const [slot, distance, spacing] of [
            [3, 40, 0],
            [3, 40, -10],
            [3, 40, Number.NaN],
            [5, 0, 0],
            [Number.NaN, 40, 48],
            [4, Number.NaN, 48],
            [50, 40, 1],
        ]) {
            const { offset, radius } = formationSlot(slot!, distance!, spacing!);
            expect(Number.isFinite(offset)).toBe(true);
            expect(Number.isFinite(radius)).toBe(true);
        }
        // A non-positive spacing still keeps neighbours 1 px apart.
        const a = formationSlot(1, 40, 0);
        const b = formationSlot(2, 40, 0);
        const gap = Math.hypot(
            Math.cos(a.offset) * a.radius - Math.cos(b.offset) * b.radius,
            Math.sin(a.offset) * a.radius - Math.sin(b.offset) * b.radius
        );
        expect(gap).toBeGreaterThanOrEqual(1 - 1e-6);
    });

    it("clamps a source's spacing to at least 1 px", () => {
        expect(minimumSpacing(0)).toBe(1);
        expect(minimumSpacing(-10)).toBe(1);
        expect(minimumSpacing(Number.NaN)).toBe(1);
        expect(minimumSpacing(48)).toBe(48);
    });

    it("trail points use its own spacing (the sprite's drawn width by default)", () => {
        const a = makeMinion({ spacing: 48, slot: 0 }).minion;
        const b = makeMinion({ spacing: 48, slot: 1 }).minion;
        const player = { x: 0, y: 0 };
        const pa = a.trailPoint(player);
        const pb = b.trailPoint(player);
        expect(Math.hypot(pa.x - pb.x, pa.y - pb.y)).toBeGreaterThanOrEqual(48 - 1e-6);
    });
});

describe("Minion pathfinding (scene navigation)", () => {
    beforeEach(() => {
        paths.length = 0;
    });

    function navigating(overrides: Partial<Record<string, unknown>> = {}) {
        const made = makeMinion({ x: 0, y: 200, ...overrides });
        // Clear lines by default (firstHit 1); tests block them per case.
        const navigation = { firstHit: vi.fn(() => 1) };
        Object.assign(made.scene, { navigation });
        // A 10x8 body at the feet: offset (-5, 0) from the container.
        Object.assign(made.minion.body, {
            x: made.minion.x - 5,
            y: made.minion.y,
            width: 10,
            height: 8,
            updateFromGameObject: vi.fn(),
        });
        return { ...made, navigation };
    }

    it("without navigation: straight line, no route", () => {
        const { minion, scene } = makeMinion({ x: 0, y: 200 });
        minion.update(0, 16);
        expect(paths).toHaveLength(0);
        expect(scene.physics.moveToObject).toHaveBeenCalled();
    });

    it("routes to its trail point through one MovementPath, replanning past 8 px", () => {
        const { minion, scene } = navigating();
        minion.update(0, 16);
        minion.update(0, 16);
        expect(paths).toHaveLength(1);
        const [path] = paths;
        expect(path!.entity).toBe(minion);
        expect(path!.request).toHaveBeenLastCalledWith(
            { x: expect.closeTo(0, 6), y: MINION_DEFAULTS.follow_distance },
            8
        );
        expect(path!.follow).toHaveBeenLastCalledWith(120, 16);
        expect(scene.physics.moveToObject).not.toHaveBeenCalled();
    });

    it("routes to a target out of reach", () => {
        const { minion } = navigating();
        const enemy = makeEnemy(0, 300);
        minion.engage(enemy as unknown as Enemy, 16);
        expect(paths[0]!.request).toHaveBeenCalledWith(enemy, 8);
    });

    it("a detour (heading for a waypoint, away from the goal) is not a snag", () => {
        const { minion } = navigating();
        minion.update(0, 100);
        // Waypoint off to the side; it moves there at full speed, no closer to the goal.
        paths[0]!.target = { x: 500, y: 200 };
        for (let frame = 0; frame < 30; frame++) {
            minion.x += 12;
            minion.update(0, 100);
        }
        expect(minion.body.reset).not.toHaveBeenCalled();
        expect(minion.stalled_ms).toBe(0);
    });

    it("its route stalled or unreachable: counts towards stuck_ms, then reappears behind", () => {
        const { minion } = navigating();
        minion.update(0, 100);
        paths[0]!.follow.mockReturnValue(false);
        // Inching forward (headway) does not reset it while the route has ended.
        for (let elapsed = 100; elapsed < MINION_DEFAULTS.stuck_ms; elapsed += 100) {
            minion.y -= 4;
            minion.update(0, 100);
            expect(minion.body.setVelocity).toHaveBeenLastCalledWith(0, 0);
            expect(minion.body.reset).not.toHaveBeenCalled();
        }
        minion.update(0, 100);
        expect(minion.body.reset).toHaveBeenCalledWith(
            expect.closeTo(0, 6),
            MINION_DEFAULTS.follow_distance
        );
        expect(paths[0]!.cancel).toHaveBeenCalled();
        expect(minion.stalled_ms).toBe(0);
    });

    it("its route ending at the point: stops (cancels), stuck clock reset", () => {
        const { minion } = navigating({ y: MINION_DEFAULTS.follow_distance + 12 });
        minion.update(0, 100);
        paths[0]!.follow.mockReturnValue(false);
        minion.stalled_ms = 400;
        minion.update(0, 100);
        expect(paths[0]!.cancel).toHaveBeenCalled();
        expect(minion.stalled_ms).toBe(0);
        expect(minion.body.reset).not.toHaveBeenCalled();
    });

    it("stop() and teleportBehind() cancel the route", () => {
        const { minion, player } = navigating();
        minion.update(0, 16);
        minion.stop();
        expect(paths[0]!.cancel).toHaveBeenCalledTimes(1);
        minion.teleportBehind(player);
        expect(paths[0]!.cancel).toHaveBeenCalledTimes(2);
    });

    it("a trail point inside an obstacle is pulled in to just short of it", () => {
        const { minion, navigation } = navigating();
        // Its body meets a tree halfway out to the trail point (0, 40).
        navigation.firstHit.mockReturnValue(0.5);
        const point = minion.safeTrailPoint({ x: 0, y: 0 });
        expect(navigation.firstHit).toHaveBeenCalledWith(
            { x: 0, y: 0 },
            { x: expect.closeTo(0, 6), y: MINION_DEFAULTS.follow_distance },
            { x: -5, y: 0, width: 10, height: 8 }
        );
        expect(point.x).toBeCloseTo(0, 6);
        expect(point.y).toBeLessThan(MINION_DEFAULTS.follow_distance / 2);
        expect(point.y).toBeGreaterThan(MINION_DEFAULTS.follow_distance / 2 - 0.01);
        minion.update(0, 16);
        expect(paths[0]!.request).toHaveBeenLastCalledWith(point, 8);
    });

    it("reappears just short of an obstacle, not inside it", () => {
        const { minion, navigation, player } = navigating();
        navigation.firstHit.mockReturnValue(0.25);
        minion.teleportBehind(player);
        const [x, y] = (minion.body.reset as Fn).mock.calls[0] as number[];
        expect(x).toBeCloseTo(0, 6);
        expect(y).toBeLessThan(MINION_DEFAULTS.follow_distance / 4);
        expect(y).toBeGreaterThan(MINION_DEFAULTS.follow_distance / 4 - 0.01);
    });

    it("the player's own spot blocked for its body: the player's position", () => {
        const { minion, navigation } = navigating();
        navigation.firstHit.mockReturnValue(0);
        expect(minion.safeTrailPoint({ x: 30, y: 70 })).toEqual({ x: 30, y: 70 });
    });

    it("a clear trail point is unchanged, and without navigation never checked", () => {
        const { minion } = navigating();
        expect(minion.safeTrailPoint({ x: 0, y: 0 })).toEqual(minion.trailPoint({ x: 0, y: 0 }));
        const plain = makeMinion().minion;
        expect(plain.safeTrailPoint({ x: 0, y: 0 })).toEqual(plain.trailPoint({ x: 0, y: 0 }));
    });

    it("cleanup releases the route once (idempotent)", () => {
        const { minion } = navigating();
        minion.update(0, 16);
        minion.cleanup();
        minion.cleanup();
        expect(paths[0]!.cleanup).toHaveBeenCalledTimes(1);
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
        expect(enemy.hit).toHaveBeenCalledWith({ power: 7, by: { killer: "minion", tags: [] } });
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
        const opts = ProjectileMock.mock.calls[0]![0];
        expect(opts.target).toBe(enemy);
        expect(enemy.hit).not.toHaveBeenCalled();
        opts.onImpact(enemy);
        expect(enemy.hit).toHaveBeenCalledWith({ power: 7, by: { killer: "minion", tags: [] } });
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
        expect(emitted).toContainEqual(["minion:dead", minion, "killed"]);
        expect(scene.events.emit).toHaveBeenCalledWith("minion:dead", minion, "killed");
        expect(minion.monster.once).toHaveBeenCalledTimes(1);

        // Already dead: further hits and deaths are no-ops.
        minion.hit(5);
        minion.die();
        expect(minion.health.adjustValue).toHaveBeenCalledTimes(2);
        expect(minion.monster.once).toHaveBeenCalledTimes(1);
    });

    it("is inert while it dies: untargetable, takes no hits, moves no more", () => {
        const { minion, scene } = makeMinion();
        minion.hit(30);
        expect(minion.alive).toBe(false);
        minion.hit(10);
        minion.update(0, 16);
        expect(minion.health.adjustValue).toHaveBeenCalledTimes(1);
        expect(scene.physics.moveToObject).not.toHaveBeenCalled();
    });

    it("carries its tags", () => {
        const { minion } = makeMinion();
        expect(minion.hasTag(MINION_TAG)).toBe(true);
        expect(minion.hasTag("test-source")).toBe(true);
        expect(minion.hasTag("turret")).toBe(false);
    });
});

describe("Minion banes", () => {
    it("a slow lowers its move speed until it expires", () => {
        const { minion, scene } = makeMinion({ x: 0, y: 200 });
        minion.banes.apply({ kind: "slow" });
        minion.update(0, 16);
        const [, , speed] = scene.physics.moveToObject.mock.calls[0] as unknown[];
        expect(speed).toBeCloseTo(120 * 0.6);
        minion.banes.expire("slow");
        minion.update(0, 16);
        expect((scene.physics.moveToObject.mock.calls[1] as unknown[])[2]).toBe(120);
    });

    it("a weaken lowers the damage it deals", () => {
        const { minion } = makeMinion();
        minion.banes.apply({ kind: "weaken" });
        const enemy = makeEnemy(0, 70);
        minion.attack(enemy as unknown as Enemy);
        expect(enemy.hit).toHaveBeenCalledWith({
            power: 7 * 0.75,
            by: { killer: "minion", tags: [] },
        });
    });

    it("DoT ticks damage it (and can kill it)", () => {
        const { minion, scene } = makeMinion();
        minion.banes.apply({
            kind: "poison",
            tick: { damage: 20, intervalMs: 1000, type: "poison" },
        });
        const tick = scene.time.addEvent.mock.results[0]!.value as {
            config: {
                callback: (...a: unknown[]) => void;
                callbackScope: unknown;
                args: unknown[];
            };
        };
        tick.config.callback.apply(tick.config.callbackScope, tick.config.args);
        expect(minion.health.adjustValue).toHaveBeenCalledWith(-20, "poison");
        tick.config.callback.apply(tick.config.callbackScope, tick.config.args);
        expect(minion.alive).toBe(false);
        // Dying clears its banes and their timers.
        expect(minion.banes.effects.list()).toEqual([]);
    });
});

describe("Minion.cleanup", () => {
    it("releases timers, the fade tween, its health and the SHUTDOWN listener; idempotent", () => {
        const { minion, scene } = makeMinion();
        const lifespan = timer();
        const attack = timer();
        const fade = { remove: vi.fn() };
        Object.assign(minion, { lifespan_timer: lifespan, attack_timer: attack, fade });
        minion.banes.apply({ kind: "poison" });
        const baneTimers = scene.time.addEvent.mock.results.map(
            (result) => result.value as { remove: Fn }
        );

        minion.cleanup();
        minion.cleanup();

        expect(lifespan.remove).toHaveBeenCalledTimes(1);
        expect(attack.remove).toHaveBeenCalledTimes(1);
        expect(fade.remove).toHaveBeenCalledTimes(1);
        expect(minion.health.cleanup).toHaveBeenCalledTimes(1);
        expect(baneTimers.length).toBeGreaterThan(0);
        baneTimers.forEach((t) => expect(t.remove).toHaveBeenCalled());
        expect(minion.banes.effects.list()).toEqual([]);
        expect(scene.events.off).toHaveBeenCalledTimes(2);
        expect(scene.events.off).toHaveBeenCalledWith(
            "enemy:attack",
            minion.onPlayerAttacked,
            minion
        );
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

describe("Minion boons (Shared Power)", () => {
    const source = {};
    const stats = { attack_power: (base: number) => base * 0.2, critical_chance: 10 };

    it("boosts the stats it has, ignoring ones it lacks, until it expires", () => {
        const { minion, scene } = makeMinion();
        minion.applyBoon(source, 15000, stats);
        expect(minion.effectiveStats.attack_power).toBeCloseTo(7 * 1.2);
        expect(minion.effectiveStats).not.toHaveProperty("critical_chance");
        expect(scene.time.addEvent).toHaveBeenCalledWith(expect.objectContaining({ delay: 15000 }));
        minion.removeBoon(source);
        expect(minion.effectiveStats.attack_power).toBe(7);
    });

    it("ends with the minion's death and ignores a late apply", () => {
        const { minion } = makeMinion();
        minion.applyBoon(source, 15000, stats);
        minion.perish("killed");
        expect(minion.banes.effects.list()).toEqual([]);
        minion.applyBoon(source, 15000, stats);
        expect(minion.banes.effects.list()).toEqual([]);
        expect(() => minion.removeBoon(source)).not.toThrow();
    });
});
