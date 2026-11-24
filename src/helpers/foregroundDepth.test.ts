// @vitest-environment node
import { describe, expect, it } from "vitest";
import { footprintDepth, foregroundDepth } from "./foregroundDepth";

const cap = { left: 336, top: 400, right: 352, bottom: 416 };
const wall = { left: 324, top: 416, right: 469, bottom: 427.5 };

describe("foreground ground footprints", () => {
    it("keeps the player in front at the actual south collision contact", () => {
        const depth = foregroundDepth(cap, [wall])! * 2;
        const bodyHeight = 8;
        const southContactFeet = wall.bottom * 2 + bodyHeight;
        expect(depth).toBe(855);
        expect(southContactFeet).toBe(863);
        expect(southContactFeet).toBeGreaterThan(depth);
        // The rejected artwork-bottom anchor was 864, hiding the whole actor.
        expect(southContactFeet).toBeLessThan(864);
    });
    it("keeps the cap in front at the actual north collision contact", () => {
        expect(wall.top * 2).toBeLessThan(foregroundDepth(cap, [wall])! * 2);
    });
    it("does not let a nearby tree move the wall anchor south", () => {
        const tree = { left: 335, top: 435.5, right: 348.5, bottom: 446.5 };
        expect(foregroundDepth(cap, [tree, wall])).toBe(wall.bottom);
        expect(foregroundDepth(cap, [wall, tree])).toBe(wall.bottom);
    });
    it("uses the deeper supporting shape when two footprints touch the cap", () => {
        const tile = { left: 0, top: 320, right: 16, bottom: 336 };
        const top = { left: 0, top: 329, right: 86, bottom: 333 };
        const base = { left: 0, top: 336, right: 45, bottom: 348 };
        expect(foregroundDepth(tile, [top, base])).toBe(348);
    });
    it("uses the renderer fallback when there is no nearby footprint", () => {
        expect(foregroundDepth(cap, [])).toBeUndefined();
        expect(foregroundDepth(cap, [{ ...wall, top: 500, bottom: 512 }])).toBeUndefined();
    });
});

describe("object sprite footprints", () => {
    // Town map values (map units): the great hall and its collision shape.
    const hall = { left: 128, top: 0, right: 240, bottom: 112 };
    const hallBase = { left: 145, top: 29.5, right: 236, bottom: 106 };
    const topWall = { left: 20, top: 19, right: 461, bottom: 28.5 };

    it("sorts at the collision shape, not the padded artwork bottom", () => {
        const depth = footprintDepth(hall, [hallBase])!;
        expect(depth).toBe(106);
        // Blocked just south of the shape, the player's feet are below it.
        const southContactFeet = hallBase.bottom + 4;
        expect(southContactFeet).toBeGreaterThan(depth);
        expect(southContactFeet).toBeLessThan(hall.bottom);
    });
    it("ignores boundary walls far wider than the sprite", () => {
        const crates = { left: 96, top: 16, right: 128, bottom: 48 };
        expect(footprintDepth(crates, [topWall])).toBeUndefined();
        expect(footprintDepth(hall, [topWall, hallBase])).toBe(106);
    });
    it("takes the deepest of several supports", () => {
        const lodge = { left: 400, top: 0, right: 464, bottom: 112 };
        const stilts = [
            { left: 409, top: 100, right: 416, bottom: 107 },
            { left: 425.5, top: 89.5, right: 439, bottom: 101.5 },
        ];
        expect(footprintDepth(lodge, stilts)).toBe(107);
    });
    it("ignores footprints outside the sprite's columns or ending below it", () => {
        const post = { left: 404.5, top: 111.5, right: 412.5, bottom: 173 };
        const lodge = { left: 400, top: 0, right: 464, bottom: 112 };
        expect(footprintDepth(lodge, [post])).toBeUndefined();
        expect(footprintDepth(hall, [{ ...hallBase, left: 240, right: 260 }])).toBeUndefined();
    });
});
