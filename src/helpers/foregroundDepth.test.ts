// @vitest-environment node
import { describe, expect, it } from "vitest";
import { foregroundDepth } from "./foregroundDepth";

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
