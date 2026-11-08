// @vitest-environment node
import { describe, it, expect, vi } from "vitest";
import type { GameObjects } from "phaser";
import MovementPath from "./MovementPath";

function mover(debug = false) {
    const graphics = {
        clear: vi.fn().mockReturnThis(),
        lineStyle: vi.fn().mockReturnThis(),
        setDepth: vi.fn().mockReturnThis(),
        beginPath: vi.fn().mockReturnThis(),
        moveTo: vi.fn().mockReturnThis(),
        lineTo: vi.fn().mockReturnThis(),
        strokePath: vi.fn(),
        destroy: vi.fn(),
    };
    const findPath = vi.fn(() => [
        { x: 30, y: 10 },
        { x: 50, y: 50 },
    ]);
    const entity = {
        x: 10,
        y: 10,
        body: { x: 6, y: 6, width: 8, height: 8, updateFromGameObject: vi.fn() },
        scene: {
            navigation: { findPath },
            physics: { moveTo: vi.fn() },
            sys: { game: { config: { physics: { arcade: { debug } } } } },
            cameras: { main: { zoom: 2 } },
            add: { graphics: vi.fn(() => graphics) },
        },
    };
    const path = new MovementPath(
        entity as unknown as GameObjects.Container & { body: Phaser.Physics.Arcade.Body }
    );
    return { entity, path, findPath, graphics };
}

describe("MovementPath", () => {
    it("preserves physics movement when replanning before container sync", () => {
        const { entity, path, findPath } = mover();
        const position = { x: 6, y: 6 };
        Object.assign(entity.body, { position });
        path.request({ x: 100, y: 100 });
        position.x = 11;
        path.request({ x: 110, y: 100 });
        expect(entity.body.updateFromGameObject).toHaveBeenCalledOnce();
        expect(findPath).toHaveBeenLastCalledWith(
            { x: 15, y: 10 },
            { x: 110, y: 100 },
            { x: -4, y: -4, width: 8, height: 8 }
        );
        expect(position).toEqual({ x: 11, y: 6 });
        path.follow(100, 16);
        expect(entity.scene.physics.moveTo).toHaveBeenLastCalledWith(entity, 25, 10, 100);
    });

    it("suspends idle drag while following and restores it on cancellation", () => {
        const { entity, path } = mover();
        const body = Object.assign(entity.body, { allowDrag: true });
        path.request({ x: 100, y: 100 });
        path.follow(100, 16);
        expect(body.allowDrag).toBe(false);
        path.cancel();
        expect(body.allowDrag).toBe(true);
    });
    it("reuses routes, follows waypoints and remembers a completed unreachable goal", () => {
        const { entity, path, findPath } = mover();
        const goal = { x: 100, y: 100 };
        path.request(goal);
        path.request(goal);
        expect(findPath).toHaveBeenCalledTimes(1);
        expect(path.follow(100, 16)).toBe(true);
        expect(entity.scene.physics.moveTo).toHaveBeenLastCalledWith(entity, 30, 10, 100);
        Object.assign(entity, { x: 30, y: 10 });
        path.follow(50, 16);
        expect(entity.scene.physics.moveTo).toHaveBeenLastCalledWith(entity, 50, 50, 50);
        Object.assign(entity, { x: 50, y: 50 });
        expect(path.follow(100, 16)).toBe(false);
        path.request(goal);
        expect(path.target).toBeUndefined();
        expect(findPath).toHaveBeenCalledTimes(1);
        path.request({ x: 150, y: 100 });
        expect(findPath).toHaveBeenCalledTimes(2);
    });

    it("caps speed for the last step so a fast actor cannot overshoot a corner", () => {
        const { entity, path } = mover();
        path.request({ x: 100, y: 100 });
        Object.assign(entity, { x: 29, y: 10 });
        path.follow(500, 100);
        expect(entity.scene.physics.moveTo).toHaveBeenLastCalledWith(entity, 30, 10, 10);
    });

    it("uses the fixed physics step when rendering faster than physics", () => {
        const { entity, path } = mover();
        Object.assign(entity.scene.physics, { world: { fixedStep: true, fps: 60 } });
        path.request({ x: 100, y: 100 });
        Object.assign(entity, { x: 29, y: 10 });
        path.follow(500, 1000 / 120);
        expect(entity.scene.physics.moveTo).toHaveBeenLastCalledWith(entity, 30, 10, 60);
    });

    it("ends an obstructed move instead of running forever", () => {
        const { path } = mover();
        path.request({ x: 100, y: 100 });
        for (let i = 0; i < 5; i++) expect(path.follow(100, 100)).toBe(true);
        expect(path.follow(100, 100)).toBe(false);
        expect(path.points).toEqual([]);
    });

    it("draws only the remaining path at one screen pixel and clears on arrival", () => {
        const { entity, path, graphics } = mover(true);
        path.request({ x: 100, y: 100 });
        path.follow(100, 16);
        expect(graphics.lineStyle).toHaveBeenCalledWith(0.5, 0x00ffff);
        expect(graphics.moveTo).toHaveBeenCalledWith(10, 10);
        expect(graphics.lineTo.mock.calls).toEqual([
            [30, 10],
            [50, 50],
        ]);
        Object.assign(entity, { x: 30, y: 10 });
        graphics.lineTo.mockClear();
        path.follow(100, 16);
        expect(graphics.lineTo.mock.calls).toEqual([[50, 50]]);
        Object.assign(entity, { x: 50, y: 50 });
        graphics.clear.mockClear();
        path.follow(100, 16);
        expect(graphics.clear).toHaveBeenCalledOnce();
        path.cleanup();
        path.cleanup();
        expect(graphics.destroy).toHaveBeenCalledOnce();
    });

    it("allocates no debug graphics with debug off and replans after cancellation", () => {
        const { entity, path, findPath } = mover();
        path.request({ x: 100, y: 100 });
        path.follow(100, 16);
        expect(entity.scene.add.graphics).not.toHaveBeenCalled();
        path.cancel();
        expect(path.points).toEqual([]);
        path.request({ x: 100, y: 100 });
        expect(findPath).toHaveBeenCalledTimes(2);
    });
});
