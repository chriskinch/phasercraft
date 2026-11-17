// @vitest-environment node
import { describe, it, expect, vi } from "vitest";
import type { Mock } from "vitest";
import EnemyRoots, { releaseRoot, rootEnemy } from "./EnemyRoots";
import type { RootClock, RootTarget } from "./EnemyRoots";

// Shared enemy root (#698). A fake scene clock fires delayedCalls at exact
// times; the enemy is a plain object at the body/sprite seam.

function clock() {
    let now = 0;
    const timers: { at: number; removed: boolean; fire: () => void; remove: () => void }[] = [];
    const time = {
        delayedCall: vi.fn((delay: number, callback: () => void) => {
            const timer = {
                at: now + delay,
                removed: false,
                fire: callback,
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
        time: time as unknown as RootClock,
        advance(ms: number) {
            now += ms;
            for (const timer of timers) {
                if (!timer.removed && timer.at <= now) {
                    timer.removed = true;
                    timer.fire();
                }
            }
        },
    };
}

interface FakeTarget extends RootTarget {
    body: {
        setMaxVelocity: Mock<(x: number, y?: number) => void>;
        checkCollision: { none: boolean };
    };
    monster: { anims: { pause: Mock<() => void>; resume: Mock<() => void> } };
}

function makeTarget(cc_duration_mult = 1): FakeTarget {
    return {
        alive: true,
        cc_duration_mult,
        body: { setMaxVelocity: vi.fn(), checkCollision: { none: false } },
        monster: { anims: { pause: vi.fn(), resume: vi.fn() } },
    };
}

const isRooted = (target: RootTarget) => target.roots?.has() ?? false;

describe("rootEnemy", () => {
    it("roots in place for the resisted duration, then frees the enemy", () => {
        const { time, advance } = clock();
        const target = makeTarget(0.5);
        const source = {};

        expect(isRooted(target)).toBe(false);
        rootEnemy(target, source, time, 6);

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
        const target = makeTarget();
        const short = {};
        const long = {};

        rootEnemy(target, long, time, 5);
        advance(1000);
        rootEnemy(target, short, time, 2);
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
        const target = makeTarget();
        const source = {};

        rootEnemy(target, source, time, 2);
        advance(1000);
        rootEnemy(target, source, time, 2);
        expect(timers[0]!.remove).toHaveBeenCalledOnce();
        advance(1000);
        expect(isRooted(target)).toBe(true);
        advance(1000);
        expect(isRooted(target)).toBe(false);
        expect(target.monster.anims.resume).toHaveBeenCalledOnce();
    });

    it("ignores a dead enemy", () => {
        const { time } = clock();
        const target = makeTarget();
        target.alive = false;

        rootEnemy(target, {}, time, 2);

        expect(target.roots).toBeUndefined();
        expect(target.body.setMaxVelocity).not.toHaveBeenCalled();
    });
});

describe("releaseRoot", () => {
    it("ends a source's root early and is idempotent", () => {
        const { time, timers, advance } = clock();
        const target = makeTarget();
        const source = {};
        rootEnemy(target, source, time, 5);

        releaseRoot(target, source);
        releaseRoot(target, source);
        advance(5000);

        expect(timers[0]!.remove).toHaveBeenCalledOnce();
        expect(isRooted(target)).toBe(false);
        expect(target.monster.anims.resume).toHaveBeenCalledOnce();
    });

    it("is safe on an enemy that was never rooted", () => {
        expect(() => releaseRoot(makeTarget(), {})).not.toThrow();
    });

    it("does not free a dead or despawned enemy", () => {
        const { time, advance } = clock();
        const dead = makeTarget();
        const gone = makeTarget();
        rootEnemy(dead, {}, time, 1);
        rootEnemy(gone, {}, time, 1);
        dead.alive = false;
        Object.assign(gone, { body: undefined });

        expect(() => advance(1000)).not.toThrow();

        expect(dead.monster.anims.resume).not.toHaveBeenCalled();
        expect(dead.body.checkCollision.none).toBe(true);
        expect(gone.monster.anims.resume).not.toHaveBeenCalled();
        expect(isRooted(dead)).toBe(false);
    });
});

describe("EnemyRoots.clear", () => {
    it("drops every root and timer without freeing the body, idempotently", () => {
        const { time, timers, advance } = clock();
        const target = makeTarget();
        rootEnemy(target, {}, time, 3);
        rootEnemy(target, {}, time, 4);
        const roots = target.roots as EnemyRoots;

        roots.clear();
        roots.clear();
        advance(5000);

        timers.forEach((timer) => expect(timer.remove).toHaveBeenCalledOnce());
        expect(roots.has()).toBe(false);
        expect(target.monster.anims.resume).not.toHaveBeenCalled();
        expect(target.body.checkCollision.none).toBe(true);
    });
});
