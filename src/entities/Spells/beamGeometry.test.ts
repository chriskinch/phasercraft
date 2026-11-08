// @vitest-environment node
import { describe, expect, it } from "vitest";
import { beamIntersectsBody, beamSegment } from "./beamGeometry";

const origin = { x: 0, y: 0 };
const horizontal = beamSegment(origin, { x: 10, y: 0 }, 100);

describe("beam geometry", () => {
    it("extends through the aim point, capped at maximum length", () => {
        expect(horizontal.end).toEqual({ x: 100, y: 0 });
        const diagonal = beamSegment({ x: 10, y: 20 }, { x: 310, y: 420 }, 50);
        expect(diagonal.end).toEqual({ x: 40, y: 60 });
        expect(beamSegment(origin, origin, 100).end).toEqual(origin);
    });

    it.each([
        [40, -5, 10, 10, true], // crossing
        [40, 1, 10, 10, false], // outside
        [101, -5, 10, 10, false], // beyond cap
        [-11, -5, 10, 10, false], // behind caster
        [100, 0, 10, 10, true], // endpoint contact
        [-5, -5, 10, 10, true], // contains origin
        [95, -5, 10, 10, true], // centre past cap, body intersects
    ])("tests body bounds at (%s,%s)", (x, y, width, height, expected) => {
        expect(beamIntersectsBody(horizontal, { x, y, width, height })).toBe(expected);
    });

    it("handles vertical, reverse and diagonal segments without bounding-box false positives", () => {
        const body = { x: 40, y: 40, width: 10, height: 10 };
        expect(beamIntersectsBody(beamSegment(origin, { x: 1, y: 1 }, 100), body)).toBe(true);
        expect(
            beamIntersectsBody(beamSegment(origin, { x: 1, y: 1 }, 100), { ...body, y: 60 })
        ).toBe(false);
        expect(beamIntersectsBody(beamSegment({ x: 45, y: 100 }, { x: 45, y: 0 }, 100), body)).toBe(
            true
        );
        expect(beamIntersectsBody(beamSegment({ x: 100, y: 45 }, origin, 100), body)).toBe(false);
        expect(beamIntersectsBody(beamSegment(origin, origin, 100), body)).toBe(false);
    });
});
