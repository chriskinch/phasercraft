import { beforeEach, describe, expect, it, vi } from "vitest";
import type { GameObjects, Scene } from "phaser";
import { clearHitFxLog, hitFxLog, playHitFx } from "./hitFx";

function setup() {
    const shape = () => {
        const s: Record<string, unknown> = { active: true, destroy: vi.fn() };
        for (const m of [
            "setScale",
            "setTint",
            "setTintMode",
            "setTexture",
            "setFlipX",
            "setVisible",
            "setDepth",
            "setStrokeStyle",
        ])
            s[m] = vi.fn(() => s);
        return s as Record<string, ReturnType<typeof vi.fn>>;
    };
    const white = shape();
    const counter = vi.fn();
    const setFollowOffset = vi.fn();
    const add = {
        sprite: vi.fn(() => white),
        rectangle: vi.fn((..._at: number[]) => shape()),
        circle: vi.fn((..._at: number[]) => shape()),
    };
    const scene = {
        add,
        tweens: { add: vi.fn(), addCounter: counter },
        cameras: { main: { setFollowOffset } },
    };
    const holder = { x: 100, y: 100, depth: 5, addAt: vi.fn(), getIndex: () => 0 };
    const sprite = {
        x: 0,
        y: 0,
        scaleX: 2,
        scaleY: 2,
        active: true,
        flipX: false,
        texture: { key: "warrior" },
        frame: { name: 1 },
    };
    const play = () =>
        playHitFx(
            scene as unknown as Scene,
            holder as unknown as GameObjects.Container,
            sprite as unknown as GameObjects.Sprite,
            { x: 200, y: 100 }
        );
    return { play, white, counter, setFollowOffset, add };
}

describe("playHitFx", () => {
    beforeEach(clearHitFxLog);

    it("logs a flash and a burst on the player until cleared", () => {
        const { play } = setup();
        play();
        expect(hitFxLog()).toEqual([
            { kind: "flash", target: "player" },
            { kind: "burst", target: "player" },
        ]);
        clearHitFxLog();
        expect(hitFxLog()).toEqual([]);
    });

    it("flashes white twice, then removes the white copy", () => {
        const { play, white, counter } = setup();
        play();
        const { onUpdate, onComplete } = counter.mock.calls[0]![0];
        const at = (ms: number) => {
            onUpdate({ getValue: () => ms });
            return white.setVisible!.mock.lastCall![0];
        };
        expect([0, 100, 150, 220, 300, 310].map(at)).toEqual([
            true,
            true,
            false,
            true,
            true,
            false,
        ]);
        onComplete();
        expect(white.destroy).toHaveBeenCalledOnce();
    });

    it("bursts on the attacker's side", () => {
        const { play, add } = setup();
        play();
        expect(add.rectangle).toHaveBeenCalledTimes(10);
        expect(add.circle.mock.calls[0]!.slice(0, 2)).toEqual([108, 100]);
    });

    it("jolts the view and puts it back, without touching Math.random", () => {
        const random = vi.spyOn(Math, "random");
        const { play, counter, setFollowOffset } = setup();
        play();
        const { onUpdate, onComplete } = counter.mock.calls[1]![0];
        for (const step of [0, 1.5, 2.9]) onUpdate({ getValue: () => step });
        expect(setFollowOffset.mock.calls).toEqual([
            [-2, 1],
            [2, -1],
            [-1, 1],
        ]);
        onComplete();
        expect(setFollowOffset).toHaveBeenLastCalledWith(0, 0);
        expect(random).not.toHaveBeenCalled();
        random.mockRestore();
    });
});
