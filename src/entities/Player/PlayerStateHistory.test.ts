// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import type { Scene, Types } from "phaser";
import PlayerStateHistory from "./PlayerStateHistory";

function setup() {
    let callback = () => {};
    let state = { health: 100, x: 1, y: 2 };
    const remove = vi.fn();
    const events = { once: vi.fn(), off: vi.fn() };
    const scene = {
        events,
        time: {
            addEvent: vi.fn((options: Types.Time.TimerEventConfig) => {
                callback = () => options.callback!();
                return { remove };
            }),
        },
    } as unknown as Scene;
    const history = new PlayerStateHistory(scene, () => state);
    return {
        history,
        scene,
        events,
        remove,
        tick: () => callback(),
        set: (value: typeof state) => {
            state = value;
        },
    };
}

describe("PlayerStateHistory", () => {
    it("records initial state and returns independent snapshots", () => {
        const { history, set, tick } = setup();
        set({ health: 50, x: 10, y: 20 });
        tick();
        expect(history.sampleAt(0)).toEqual({ health: 50, x: 10, y: 20 });
        expect(history.sampleAt(100)).toEqual({ health: 100, x: 1, y: 2 });
        history.sampleAt(0)!.health = 0;
        expect(history.sampleAt(0)!.health).toBe(50);
    });

    it("wraps the ring and clamps requests to retained history", () => {
        const { history, set, tick } = setup();
        for (let i = 1; i <= 100; i++) {
            set({ health: i, x: i, y: i });
            tick();
        }
        expect(history.sampleAt(5010)!.health).toBe(49);
        expect(history.sampleAt(100000)!.health).toBe(40);
        expect(history.sampleAt(-1)!.health).toBe(100);
        expect(history.sampleAt(NaN)).toBeUndefined();
    });

    it("does not advance when the scene timer is paused", () => {
        const { history, set, tick, scene } = setup();
        expect(scene.time.addEvent).toHaveBeenCalledWith(
            expect.objectContaining({ delay: 100, loop: true })
        );
        set({ health: 10, x: 30, y: 40 });
        // Pausing the scene suppresses timer callbacks; wall time is irrelevant.
        vi.useFakeTimers();
        try {
            vi.advanceTimersByTime(10000);
            expect(history.sampleAt(0)!.health).toBe(100);
            tick();
            expect(history.sampleAt(0)!.health).toBe(10);
            expect(history.sampleAt(100)!.health).toBe(100);
        } finally {
            vi.useRealTimers();
        }
    });

    it("cleans up once on shutdown and ignores late timer callbacks", () => {
        const { history, events, remove, tick } = setup();
        const [, cleanup, context] = events.once.mock.calls[0]!;
        cleanup.call(context);
        history.cleanup();
        tick();
        expect(remove).toHaveBeenCalledOnce();
        expect(events.off).toHaveBeenCalledWith("shutdown", cleanup, context);
        expect(history.sampleAt(0)).toBeUndefined();
    });
});
