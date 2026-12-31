import type { GameObjects, Math as PhaserMath } from "phaser";
import type { GameSceneLike } from "@/types/scene";
import type { Point, Zone } from "./zones";

// The ground telegraph of a signature move (#1170): a red zone outline with a
// fill that grows from the enemy outward over the windup, in the style of the
// trial boss's nuke (boss/trialNuke.ts). Drawn as polygons from the same zone
// numbers the hit test uses. One Graphics per move in progress (at most two
// per player at once), destroyed when the windup ends.

const ZONE_COLOUR = 0xff3b3b;
const OUTLINE_ALPHA = 0.8;
const BASE_ALPHA = 0.12;
const FILL_ALPHA = 0.35;
const ARC_STEP = Math.PI / 24;
// Below the creatures standing in it.
const GROUND_DEPTH = 1;

function arc(c: Point, r: number, from: number, to: number): Point[] {
    const steps = Math.max(2, Math.ceil(Math.abs(to - from) / ARC_STEP));
    return Array.from({ length: steps + 1 }, (_, i) => {
        const a = from + ((to - from) * i) / steps;
        return { x: c.x + Math.cos(a) * r, y: c.y + Math.sin(a) * r };
    });
}

/** The zone's outline as a polygon, its size scaled by `scale` (0..1). */
export function zonePolygon(zone: Zone, scale = 1): Point[] {
    const { origin: o, angle } = zone;
    const size = zone.size * scale;
    switch (zone.shape) {
        case "circle":
            return arc(o, size, 0, Math.PI * 2);
        case "line": {
            const h = zone.width / 2;
            const c = Math.cos(angle);
            const s = Math.sin(angle);
            const at = (along: number, across: number): Point => ({
                x: o.x + c * along - s * across,
                y: o.y + s * along + c * across,
            });
            return [at(0, -h), at(size, -h), at(size, h), at(0, h)];
        }
        case "cone":
        case "halfCircle": {
            const half = zone.shape === "cone" ? zone.spread / 2 : Math.PI / 2;
            return [{ ...o }, ...arc(o, size, angle - half, angle + half)];
        }
        case "ring": {
            const from = angle + zone.gap / 2;
            const to = angle + Math.PI * 2 - zone.gap / 2;
            const inner = Math.max(0, size - zone.width);
            return [...arc(o, size, from, to), ...arc(o, inner, to, from)];
        }
    }
}

// Graphics only reads x and y off its points; plain objects stand in for Vector2.
const asPoints = (points: Point[]): PhaserMath.Vector2[] => points as PhaserMath.Vector2[];

export class TelegraphView {
    private graphics: GameObjects.Graphics | null;

    constructor(
        scene: GameSceneLike,
        private readonly zones: readonly Zone[]
    ) {
        this.graphics = scene.add.graphics().setDepth(GROUND_DEPTH);
        this.draw(0);
    }

    /** Redraws with the fill at `fill` (0..1). */
    draw(fill: number): void {
        const g = this.graphics;
        if (!g) return;
        g.clear();
        for (const zone of this.zones) {
            const outline = asPoints(zonePolygon(zone));
            g.fillStyle(ZONE_COLOUR, BASE_ALPHA).fillPoints(outline, true);
            g.lineStyle(2, ZONE_COLOUR, OUTLINE_ALPHA).strokePoints(outline, true);
            if (fill > 0)
                g.fillStyle(ZONE_COLOUR, FILL_ALPHA).fillPoints(
                    asPoints(zonePolygon(zone, fill)),
                    true
                );
        }
    }

    /** Idempotent. */
    destroy(): void {
        this.graphics?.destroy();
        this.graphics = null;
    }
}
