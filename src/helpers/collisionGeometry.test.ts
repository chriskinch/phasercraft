// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Tilemaps } from "phaser";
import { collisionRectangles } from "./collisionGeometry";

describe("collisionRectangles", () => {
    it("merges solid runs without filling gaps and respects scale and layer offsets", () => {
        const layer = {
            x: 10,
            y: -4,
            scaleX: 2,
            scaleY: 3,
            layer: {
                data: [
                    [1, 1, 0, 1],
                    [1, 1, 0, 1],
                    [0, 1, 0, 0],
                ].map((row, y) =>
                    row.map((solid, x) =>
                        solid
                            ? {
                                  collides: true,
                                  pixelX: x * 4,
                                  pixelY: y * 4,
                                  width: 4,
                                  height: 4,
                              }
                            : null
                    )
                ),
            },
        } as unknown as Tilemaps.TilemapLayer;
        expect(collisionRectangles([layer])).toEqual([
            { x: 10, y: -4, width: 16, height: 24 },
            { x: 34, y: -4, width: 8, height: 24 },
            { x: 18, y: 20, width: 8, height: 12 },
        ]);
    });
});
