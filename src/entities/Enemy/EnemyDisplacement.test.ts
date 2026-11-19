import { describe, expect, it, vi } from "vitest";
import { stubEffects } from "@entities/Effects/testEffects";
import type { Physics, Tweens, Types } from "phaser";
import EnemyDisplacement from "./EnemyDisplacement";
import type EnemyType from "./Enemy";

function setup(enabled = true) {
    const body = {
        enable: enabled,
        stop: vi.fn(),
        reset: vi.fn(),
        setAcceleration: vi.fn(),
        setVelocity: vi.fn(),
    };
    const target = {
        x: 10,
        y: 20,
        alive: true,
        body: body as unknown as Physics.Arcade.Body | undefined,
        setPosition(x: number, y: number) {
            this.x = x;
            this.y = y;
        },
    };
    const tweens: {
        config: Types.Tweens.NumberTweenBuilderConfig;
        tween: Tweens.Tween;
        remove: ReturnType<typeof vi.fn>;
        advance(progress: number): void;
    }[] = [];
    const manager = {
        addCounter(config: Types.Tweens.NumberTweenBuilderConfig) {
            let progress = 0;
            const remove = vi.fn();
            const tween = { getValue: () => progress, remove } as unknown as Tweens.Tween;
            tweens.push({
                config,
                tween,
                remove,
                advance(value: number) {
                    progress = value;
                    config.onUpdate?.(tween, target, "value", progress, 0);
                    if (value === 1) config.onComplete?.(tween, [target]);
                },
            });
            return tween;
        },
    } as unknown as Tweens.TweenManager;
    const displacement = new EnemyDisplacement(target);
    return { body, target, manager, tweens, displacement };
}

describe("EnemyDisplacement", () => {
    it("suspends physics, reaches the centre over 400ms and restores the body", () => {
        const { body, target, manager, tweens, displacement } = setup();
        displacement.pull(manager, { x: 110, y: 60 });
        expect(displacement.active).toBe(true);
        expect(body.enable).toBe(false);
        expect(body.stop).toHaveBeenCalledOnce();
        expect(tweens[0]!.config.duration).toBe(400);
        tweens[0]!.advance(0.5);
        expect([target.x, target.y]).toEqual([60, 40]);
        expect(body.reset).toHaveBeenLastCalledWith(60, 40);
        tweens[0]!.advance(1);
        expect([target.x, target.y]).toEqual([110, 60]);
        expect(body.enable).toBe(true);
        expect(displacement.active).toBe(false);
    });

    it("copies the destination and supports a caller-specified duration", () => {
        const { target, manager, tweens, displacement } = setup();
        const destination = { x: 110, y: 60 };
        displacement.pull(manager, destination, 800);
        destination.x = 900;
        expect(tweens[0]!.config.duration).toBe(800);
        tweens[0]!.advance(1);
        expect(target.x).toBe(110);
    });

    it("replaces a pull from the current position and ignores stale callbacks", () => {
        const { body, target, manager, tweens, displacement } = setup();
        displacement.pull(manager, { x: 110, y: 60 });
        tweens[0]!.advance(0.5);
        displacement.pull(manager, { x: 80, y: 80 });
        expect(tweens[0]!.remove).toHaveBeenCalledOnce();
        tweens[0]!.advance(1);
        expect([target.x, target.y]).toEqual([60, 40]);
        expect(body.enable).toBe(false);
        tweens[1]!.advance(1);
        expect([target.x, target.y]).toEqual([80, 80]);
        expect(body.enable).toBe(true);
    });

    it("never enables a body that was disabled before the pull", () => {
        const { body, manager, tweens, displacement } = setup(false);
        displacement.pull(manager, { x: 0, y: 0 });
        tweens[0]!.advance(1);
        expect(body.enable).toBe(false);
    });

    it("death stops the tween without moving or enabling the corpse", () => {
        const { body, target, manager, tweens, displacement } = setup();
        displacement.pull(manager, { x: 110, y: 60 });
        target.alive = false;
        tweens[0]!.advance(0.5);
        expect(tweens[0]!.remove).toHaveBeenCalledOnce();
        expect([target.x, target.y]).toEqual([10, 20]);
        expect(body.enable).toBe(false);
        expect(displacement.active).toBe(false);
    });

    it("teardown is idempotent and tolerates a destroyed body", () => {
        const { body, target, manager, tweens, displacement } = setup();
        displacement.pull(manager, { x: 110, y: 60 });
        target.body = undefined;
        displacement.stop(false);
        displacement.stop(false);
        tweens[0]!.advance(1);
        expect(tweens[0]!.remove).toHaveBeenCalledOnce();
        expect(body.reset).not.toHaveBeenCalled();
        expect(body.enable).toBe(false);
        expect(target.x).toBe(10);
    });

    it("rejects dead/missing targets and invalid points or durations", () => {
        const { target, manager, tweens, displacement } = setup();
        displacement.pull(manager, { x: NaN, y: 0 });
        displacement.pull(manager, { x: 0, y: Infinity });
        for (const duration of [0, -1, NaN, Infinity])
            displacement.pull(manager, { x: 0, y: 0 }, duration);
        target.alive = false;
        displacement.pull(manager, { x: 0, y: 0 });
        target.alive = true;
        target.body = undefined;
        displacement.pull(manager, { x: 0, y: 0 });
        expect(tweens).toHaveLength(0);
    });
});

// Exercise the actual Enemy seam, including route suspension and lifecycle.
describe("Enemy displacement integration", () => {
    it.each(["normal", "rooted", "stunned", "frozen", "boss"])(
        "pulls a %s enemy without consuming its control effects",
        async (state) => {
            const { default: Enemy } = await import("./Enemy");
            const { target, manager, tweens, body } = setup();
            Object.setPrototypeOf(target, Enemy.prototype);
            const enemy = target as unknown as EnemyType;
            const roots = { has: () => state === "rooted" };
            const stunned = state === "stunned" || state === "frozen";
            const effects = stubEffects({ stun: stunned, frozen: state === "frozen" });
            const movement = { cancel: vi.fn(), request: vi.fn(), cleanup: vi.fn() };
            const scene = { tweens: manager, player: { x: 200, y: 200 } };
            Object.assign(enemy, {
                scene,
                target: scene.player,
                roots,
                effects,
                movement,
                state: "spawned",
                health: { update: vi.fn(), getValue: () => 100 },
                updateFoe: vi.fn(),
                distanceToTarget: () => 200,
                isInAggroDistance: () => true,
                states: { movement: "chasing", attack: "primed" },
                caution: 1,
                monster: { unfreeze: vi.fn(), freeze: vi.fn() },
                movementAnimationHandler: vi.fn(),
            });
            if (state === "boss") Object.defineProperty(enemy, "cc_duration_mult", { value: 0.5 });
            enemy.displaceTo({ x: 110, y: 60 });
            enemy.move({ target: scene.player });
            enemy.update(0, 16);
            expect(movement.cancel).toHaveBeenCalledOnce();
            expect(movement.request).not.toHaveBeenCalled();
            expect(tweens[0]!.config.duration).toBe(400);
            tweens[0]!.advance(1);
            expect([enemy.x, enemy.y]).toEqual([110, 60]);
            expect(body.enable).toBe(true);
            expect(enemy.roots).toBe(roots);
            expect(enemy.effects).toBe(effects);
            expect(enemy.isRooted()).toBe(state === "rooted");
            expect(enemy.isStunned()).toBe(stunned);
            enemy.update(400, 16);
            if (!stunned) expect(movement.request).toHaveBeenCalled();
        }
    );

    it("cleanup removes the pull idempotently and stale callbacks cannot move it", async () => {
        const { default: Enemy } = await import("./Enemy");
        const { target, manager, tweens, body } = setup();
        Object.setPrototypeOf(target, Enemy.prototype);
        const enemy = target as unknown as EnemyType;
        Object.assign(enemy, { scene: { tweens: manager }, scene_events: { off: vi.fn() } });
        enemy.displaceTo({ x: 110, y: 60 });
        enemy.cleanup();
        enemy.cleanup();
        tweens[0]!.advance(1);
        expect(tweens[0]!.remove).toHaveBeenCalledOnce();
        expect(enemy.isDisplaced()).toBe(false);
        expect(body.enable).toBe(false);
        expect(enemy.x).toBe(10);
    });
});
