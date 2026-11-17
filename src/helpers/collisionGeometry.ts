import type { Tilemaps } from "phaser";
import type { Rect } from "./walkability";

/** Merge collidable tile runs, including the invisible fine shoreline layer. */
export function collisionRectangles(layers: readonly Tilemaps.TilemapLayer[]): Rect[] {
    const rectangles: Rect[] = [];
    for (const layer of layers) {
        let previous = new Map<string, Rect>();
        for (const row of layer.layer.data) {
            const current = new Map<string, Rect>();
            for (let x = 0; x < row.length; x++) {
                const first = row[x];
                if (!first?.collides) continue;
                let last = first;
                while (row[x + 1]?.collides) last = row[++x]!;
                const rect = {
                    x: layer.x + first.pixelX * layer.scaleX,
                    y: layer.y + first.pixelY * layer.scaleY,
                    width: (last.pixelX + last.width - first.pixelX) * layer.scaleX,
                    height: first.height * layer.scaleY,
                };
                const key = `${rect.x},${rect.width}`;
                const above = previous.get(key);
                if (above && above.y + above.height === rect.y) {
                    above.height += rect.height;
                    current.set(key, above);
                } else {
                    rectangles.push(rect);
                    current.set(key, rect);
                }
            }
            previous = current;
        }
    }
    return rectangles;
}
