// @vitest-environment node
import { describe, it, expect } from "vitest";
import NavigationMap from "./pathfinding";
import type { Point } from "./spawnGeometry";
import type { Rect } from "./walkability";

const bounds = { x: 0, y: 0, width: 240, height: 200 };
const body = { x: -4, y: -4, width: 8, height: 8 };

function expectClear(map: NavigationMap, start: Point, path: Point[], footprint = body) {
    for (const point of path) {
        expect(map.firstHit(start, point, footprint)).toBe(1);
        start = point;
    }
}

describe("NavigationMap", () => {
    it("finds the shortest route through a narrow passage between grid coordinates", () => {
        const map = new NavigationMap(bounds, [
            { x: 0, y: 96, width: 80, height: 8 },
            { x: 94, y: 96, width: 146, height: 8 },
        ]);
        const start = { x: 30, y: 40 };
        const goal = { x: 180, y: 160 };
        const path = map.findPath(start, goal, body);
        expect(path.at(-1)).toEqual(goal);
        expectClear(map, start, path);
    });

    it("allows a valid starting point to move away from a nearby wall", () => {
        const map = new NavigationMap(bounds, [{ x: 80, y: 20, width: 20, height: 100 }]);
        const start = { x: 75.75, y: 70 };
        const goal = { x: 20, y: 70 };
        expect(map.findPath(start, goal, body)).toEqual([goal]);
    });

    it("uses exact tangent corners for the shortest geometric detour", () => {
        const map = new NavigationMap(bounds, [{ x: 90, y: 40, width: 40, height: 100 }]);
        expect(map.findPath({ x: 30, y: 60 }, { x: 200, y: 60 }, body)).toEqual([
            { x: 85.5, y: 35.5 },
            { x: 134.5, y: 35.5 },
            { x: 200, y: 60 },
        ]);
    });
    it("keeps an unobstructed route straight and ends at the exact click", () => {
        const map = new NavigationMap(bounds, []);
        expect(map.findPath({ x: 10, y: 20 }, { x: 205, y: 127 }, body)).toEqual([
            { x: 205, y: 127 },
        ]);
    });

    it("takes the shorter side of an obstacle and smooths redundant grid steps", () => {
        const map = new NavigationMap(bounds, [{ x: 90, y: 40, width: 40, height: 100 }]);
        const start = { x: 30, y: 60 };
        const goal = { x: 200, y: 60 };
        const path = map.findPath(start, goal, body);
        expect(path.length).toBeGreaterThan(1);
        expect(path.length).toBeLessThanOrEqual(4);
        expect(path.slice(0, -1).every((p) => p.y < 40)).toBe(true);
        expect(path.at(-1)).toEqual(goal);
        expectClear(map, start, path);
    });

    it("routes around a concave barrier without clipping corners", () => {
        const map = new NavigationMap(bounds, [
            { x: 80, y: 40, width: 15, height: 100 },
            { x: 80, y: 125, width: 75, height: 15 },
            { x: 140, y: 40, width: 15, height: 100 },
        ]);
        const start = { x: 120, y: 80 };
        const goal = { x: 200, y: 160 };
        const path = map.findPath(start, goal, body);
        expect(path.at(-1)).toEqual(goal);
        expect(path.some((p) => p.y < 40)).toBe(true);
        expectClear(map, start, path);
    });

    it("falls back on the original ray when the click is inside a collider", () => {
        const map = new NavigationMap(bounds, [
            { x: 80, y: 0, width: 20, height: 200 },
            { x: 170, y: 30, width: 40, height: 40 },
        ]);
        const path = map.findPath({ x: 20, y: 50 }, { x: 190, y: 50 }, body);
        expect(path).toHaveLength(1);
        expect(path[0]!.x).toBeCloseTo(75.499);
        expect(path[0]!.y).toBe(50);
        expectClear(map, { x: 20, y: 50 }, path);
    });

    it("uses the first ray collision when an open destination is disconnected", () => {
        const map = new NavigationMap(bounds, [{ x: 80, y: 0, width: 20, height: 200 }]);
        const start = { x: 20, y: 50 };
        const goal = { x: 190, y: 120 };
        const [end] = map.findPath(start, goal, body);
        expect(end!.x).toBeCloseTo(75.5, 2);
        expect((end!.y - start.y) / (end!.x - start.x)).toBeCloseTo(70 / 170);
        expectClear(map, start, [end!]);
    });

    it("accounts for body offsets at the feet and for world bounds", () => {
        const map = new NavigationMap(bounds, [{ x: 80, y: 80, width: 30, height: 30 }]);
        const feet = { x: -12, y: 24, width: 24, height: 8 };
        const [end] = map.findPath({ x: 20, y: 60 }, { x: 95, y: 60 }, feet);
        expect(end!.x).toBeCloseTo(67.499);
        const [edge] = new NavigationMap(bounds, []).findPath(
            { x: 20, y: 60 },
            { x: 500, y: 60 },
            feet
        );
        expect(edge!.x).toBeCloseTo(228, 2);
    });

    it("rejects gaps narrower than the footprint", () => {
        const obstacles: Rect[] = [
            { x: 80, y: 0, width: 20, height: 95 },
            { x: 80, y: 105, width: 20, height: 95 },
        ];
        const map = new NavigationMap(bounds, obstacles);
        const start = { x: 20, y: 100 };
        const goal = { x: 200, y: 100 };
        expect(map.findPath(start, goal, body).at(-1)).toEqual(goal);
        const wide = { x: -8, y: -8, width: 16, height: 16 };
        const path = map.findPath(start, goal, wide);
        expect(path[0]!.x).toBeCloseTo(71.499);
        expectClear(map, start, path, wide);
    });
});
