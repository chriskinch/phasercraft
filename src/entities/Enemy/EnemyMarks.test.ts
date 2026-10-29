import { describe, expect, it, vi } from "vitest";
import EnemyMarks from "./EnemyMarks";
import type { MarkRequest } from "./EnemyMarks";

function setup() {
    const timers: { fire(): void; remove: ReturnType<typeof vi.fn>; delay: number }[] = [];
    const clock = {
        addEvent: vi.fn((config: { delay: number; callback: () => void }) => {
            const timer = { fire: config.callback, remove: vi.fn(), delay: config.delay };
            timers.push(timer);
            return timer as unknown as Phaser.Time.TimerEvent;
        }),
    };
    const target = { alive: true, active: true, health: { getValue: () => 100 } };
    const changed = vi.fn();
    const marks = new EnemyMarks(clock as unknown as Phaser.Time.Clock, target, changed);
    const hit = vi.fn();
    const request: MarkRequest = {
        kind: "death",
        source: "player",
        durationMs: 6000,
        pendingHit: hit,
    };
    return { marks, hit, timers, target, changed, request };
}

describe("enemy marks", () => {
    it("expires exactly once and exposes a detached death snapshot during its lethal hit", () => {
        const { marks, hit, timers, request } = setup();
        const id = marks.apply(request);
        hit.mockImplementation(() => {
            expect(marks.list()).toEqual([{ id, kind: "death", source: "player" }]);
            marks.resolveAll(); // Reentrant tag reactions cannot hit twice.
        });
        expect(timers[0].delay).toBe(6000);
        timers[0].fire();
        timers[0].fire();
        expect(hit).toHaveBeenCalledOnce();
        expect(marks.list()).toEqual([]);
    });

    it("resolves every independent mark early, cancels expiry, and never repeats a hit", () => {
        const { marks, hit, timers, request } = setup();
        const first = marks.apply(request);
        const second = marks.apply(request);
        expect(first).not.toBe(second);
        marks.resolveAll();
        timers.forEach((timer) => {
            expect(timer.remove).toHaveBeenCalledWith(false);
            timer.fire();
        });
        expect(hit).toHaveBeenCalledTimes(2);
        expect(marks.list()).toEqual([]);
    });

    it("keeps all paid marks in the lethal hit snapshot, then discards the rest on death", () => {
        const { marks, hit, timers, target, request } = setup();
        marks.apply(request);
        marks.apply(request);
        let snapshot = marks.list();
        hit.mockImplementation(() => {
            snapshot = marks.list();
            target.alive = false;
            marks.clear();
        });
        marks.resolveAll();
        timers.forEach((timer) => timer.fire());
        expect(snapshot).toHaveLength(2);
        expect(hit).toHaveBeenCalledOnce();
        expect(marks.list()).toEqual([]);
    });

    it.each(["dead", "inactive", "zero-health"])("ignores a %s target", (state) => {
        const { marks, hit, timers, target, request } = setup();
        marks.apply(request);
        if (state === "dead") target.alive = false;
        else if (state === "inactive") target.active = false;
        else target.health.getValue = () => 0;
        timers[0].fire();
        expect(hit).not.toHaveBeenCalled();
        expect(marks.apply(request)).toBeUndefined();
    });

    it("cleanup discards pending hits and is idempotent", () => {
        const { marks, hit, timers, request } = setup();
        marks.apply(request);
        marks.clear();
        marks.clear();
        timers[0].fire();
        expect(timers[0].remove).toHaveBeenCalledOnce();
        expect(hit).not.toHaveBeenCalled();
    });

    it("removes only a requested mark without resolving it", () => {
        const { marks, hit, timers, request } = setup();
        const first = marks.apply(request)!;
        const second = marks.apply(request)!;
        marks.remove(first);
        marks.remove(first);
        expect(marks.list().map((mark) => mark.id)).toEqual([second]);
        timers[0].fire();
        expect(hit).not.toHaveBeenCalled();
        timers[1].fire();
        expect(hit).toHaveBeenCalledOnce();
    });

    it("a source cannot mutate the tracker through its snapshots", () => {
        const { marks, request } = setup();
        marks.apply(request);
        marks.list()[0].kind = "changed";
        expect(marks.list()[0].kind).toBe("death");
    });
});

describe("deferred mark death", () => {
    it("retains the lethal resolving mark and every unpaid hit through later death processing", () => {
        const { marks, hit, timers, target, request } = setup();
        let health = 100;
        target.health.getValue = () => health;
        const first = marks.apply(request);
        const second = marks.apply(request);
        hit.mockImplementation(() => {
            health = 0;
        });
        timers[0].fire();
        marks.resolveAll();
        timers[1].fire();
        expect(target.alive).toBe(true);
        expect(hit).toHaveBeenCalledOnce();
        expect(marks.list().map((mark) => mark.id)).toEqual([first, second]);
        const deathSnapshot = marks.list();
        target.alive = false;
        marks.clear();
        timers.forEach((timer) => timer.fire());
        expect(deathSnapshot).toHaveLength(2);
        expect(marks.list()).toEqual([]);
        expect(hit).toHaveBeenCalledOnce();
    });

    it("does not swallow an exception after a hit reaches zero health", () => {
        const { marks, hit, timers, target, request } = setup();
        let health = 100;
        target.health.getValue = () => health;
        marks.apply(request);
        hit.mockImplementation(() => {
            health = 0;
            throw new Error("hit failed");
        });
        expect(() => timers[0].fire()).toThrow("hit failed");
        expect(marks.list()).toHaveLength(1);
        marks.clear();
    });
});
