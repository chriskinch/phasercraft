import { describe, it, expect, vi } from "vitest";
import type { Mock } from "vitest";
import Enemy from "./Enemy";
import { releaseRoot, rootEnemy } from "./roots";
import { attachEffects } from "@entities/Effects/testEffects";

// Shared enemy root (#698) as a `root` effect (#639). A fake scene clock fires
// timers at exact times; the enemy is constructor-free on the real prototype,
// with real Effects, faked at the body/sprite seam.

function clock() {
    let now = 0;
    const timers: { at: number; removed: boolean; fire: () => void; remove: () => void }[] = [];
    const time = {
        addEvent: vi.fn((config: { delay: number; callback: () => void }) => {
            const timer = {
                at: now + config.delay,
                removed: false,
                fire: config.callback,
                remove: vi.fn(() => {
                    timer.removed = true;
                }),
            };
            timers.push(timer);
            return timer;
        }),
    };
    return {
        timers,
        time,
        advance(ms: number) {
            now += ms;
            for (const timer of [...timers]) {
                if (!timer.removed && timer.at <= now) {
                    timer.removed = true;
                    timer.fire();
                }
            }
        },
    };
}

type FakeTarget = Enemy & {
    body: {
        setMaxVelocity: Mock<(x: number, y?: number) => void>;
        checkCollision: { none: boolean };
    };
    monster: { anims: { pause: Mock<() => void>; resume: Mock<() => void> } };
};

function makeTarget(time: ReturnType<typeof clock>["time"], cc_duration_mult = 1): FakeTarget {
    const target = Object.create(Enemy.prototype) as FakeTarget;
    Object.defineProperty(target, "cc_duration_mult", { value: cc_duration_mult });
    Object.assign(target, {
        alive: true,
        base_stats: {},
        stats: {},
        body: { setMaxVelocity: vi.fn(), checkCollision: { none: false } },
        monster: { anims: { pause: vi.fn(), resume: vi.fn() } },
    });
    attachEffects(target, time as never);
    return target;
}

const isRooted = (target: Enemy) => target.isRooted();

describe("rootEnemy", () => {
    it("roots in place for the resisted duration, then frees the enemy", () => {
        const { time, advance } = clock();
        const target = makeTarget(time, 0.5);
        const source = {};

        expect(isRooted(target)).toBe(false);
        rootEnemy(target, source, 6);

        expect(isRooted(target)).toBe(true);
        expect(target.body.setMaxVelocity).toHaveBeenLastCalledWith(0, 0);
        expect(target.monster.anims.pause).toHaveBeenCalledOnce();
        expect(target.body.checkCollision.none).toBe(true);

        advance(2999);
        expect(isRooted(target)).toBe(true);
        advance(1);
        expect(isRooted(target)).toBe(false);
        expect(target.body.setMaxVelocity).toHaveBeenLastCalledWith(10000, 10000);
        expect(target.monster.anims.resume).toHaveBeenCalledOnce();
        expect(target.body.checkCollision.none).toBe(false);
    });

    it("keeps the enemy rooted until the last independent source ends", () => {
        const { time, advance } = clock();
        const target = makeTarget(time);
        const short = {};
        const long = {};

        rootEnemy(target, long, 5);
        advance(1000);
        rootEnemy(target, short, 2);
        advance(2000);
        // The shorter root ended; the longer source still holds the enemy.
        expect(isRooted(target)).toBe(true);
        expect(target.monster.anims.resume).not.toHaveBeenCalled();
        expect(target.body.checkCollision.none).toBe(true);

        advance(2000);
        expect(isRooted(target)).toBe(false);
        expect(target.monster.anims.resume).toHaveBeenCalledOnce();
    });

    it("refreshes only the same source's timer", () => {
        const { time, timers, advance } = clock();
        const target = makeTarget(time);
        const source = {};

        rootEnemy(target, source, 2);
        advance(1000);
        rootEnemy(target, source, 2);
        expect(timers[0]!.remove).toHaveBeenCalledOnce();
        advance(1000);
        expect(isRooted(target)).toBe(true);
        advance(1000);
        expect(isRooted(target)).toBe(false);
        expect(target.monster.anims.resume).toHaveBeenCalledOnce();
    });

    it("ignores a dead enemy", () => {
        const { time } = clock();
        const target = makeTarget(time);
        target.alive = false;

        rootEnemy(target, {}, 2);

        expect(target.effects.list()).toEqual([]);
        expect(target.body.setMaxVelocity).not.toHaveBeenCalled();
    });
});

describe("releaseRoot", () => {
    it("ends a source's root early and is idempotent", () => {
        const { time, timers, advance } = clock();
        const target = makeTarget(time);
        const source = {};
        rootEnemy(target, source, 5);

        releaseRoot(target, source);
        releaseRoot(target, source);
        advance(5000);

        expect(timers[0]!.remove).toHaveBeenCalledOnce();
        expect(isRooted(target)).toBe(false);
        expect(target.monster.anims.resume).toHaveBeenCalledOnce();
    });

    it("is safe on an enemy that was never rooted", () => {
        const { time } = clock();
        expect(() => releaseRoot(makeTarget(time), {})).not.toThrow();
    });

    it("does not free a dead or despawned enemy", () => {
        const { time, advance } = clock();
        const dead = makeTarget(time);
        const gone = makeTarget(time);
        rootEnemy(dead, {}, 1);
        rootEnemy(gone, {}, 1);
        dead.alive = false;
        Object.assign(gone, { body: undefined });

        expect(() => advance(1000)).not.toThrow();

        expect(dead.monster.anims.resume).not.toHaveBeenCalled();
        expect(dead.body.checkCollision.none).toBe(true);
        expect(gone.monster.anims.resume).not.toHaveBeenCalled();
        expect(isRooted(dead)).toBe(false);
    });
});

describe("roots on cleanup", () => {
    it("drops every root and timer without freeing the body, idempotently", () => {
        const { time, timers, advance } = clock();
        const target = makeTarget(time);
        rootEnemy(target, {}, 3);
        rootEnemy(target, {}, 4);

        target.effects.cleanup();
        target.effects.cleanup();
        advance(5000);

        timers.forEach((timer) => expect(timer.remove).toHaveBeenCalledOnce());
        expect(isRooted(target)).toBe(false);
        expect(target.monster.anims.resume).not.toHaveBeenCalled();
        expect(target.body.checkCollision.none).toBe(true);
    });

    it("re-locks a rooted enemy on every application", () => {
        const { time } = clock();
        const target = makeTarget(time);
        const source = {};
        rootEnemy(target, source, 3);
        rootEnemy(target, source, 3);
        expect(target.monster.anims.pause).toHaveBeenCalledTimes(2);
    });
});
