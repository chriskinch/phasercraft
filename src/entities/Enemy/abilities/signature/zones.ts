import type { SignatureAbilityDef, ZoneShape } from "@/types/game";

// Pure geometry of signature-move ground zones (#1170). A zone is fixed when
// the windup starts (aimed at the target then), so a player who moves or
// dashes during the windup can leave it. Hit tests use the same numbers the
// telegraph draws, in world px.

export interface Point {
    x: number;
    y: number;
}

/** One zone on the ground. `angle` is the facing, in radians. */
export interface Zone {
    shape: Exclude<ZoneShape, "fan">;
    origin: Point;
    angle: number;
    size: number;
    /** Line width, or ring thickness. */
    width: number;
    /** Cone opening, radians. */
    spread: number;
    /** Ring opening, radians, centred on `angle`. */
    gap: number;
}

export const DEFAULT_LINE_WIDTH = 48;
export const DEFAULT_RING_WIDTH = 32;
export const DEFAULT_CONE_SPREAD = 60;
export const DEFAULT_FAN_SPREAD = 25;
export const DEFAULT_RING_GAP = 50;
const DEG = Math.PI / 180;

/** Smallest signed difference between two angles, in (-π, π]. */
export function angleDiff(a: number, b: number): number {
    let d = (a - b) % (2 * Math.PI);
    if (d > Math.PI) d -= 2 * Math.PI;
    if (d <= -Math.PI) d += 2 * Math.PI;
    return d;
}

export function zoneContains(zone: Zone, p: Point): boolean {
    const dx = p.x - zone.origin.x;
    const dy = p.y - zone.origin.y;
    const dist = Math.hypot(dx, dy);
    const facing = angleDiff(Math.atan2(dy, dx), zone.angle);
    switch (zone.shape) {
        case "circle":
            return dist <= zone.size;
        case "line": {
            const along = dx * Math.cos(zone.angle) + dy * Math.sin(zone.angle);
            const across = -dx * Math.sin(zone.angle) + dy * Math.cos(zone.angle);
            return along >= 0 && along <= zone.size && Math.abs(across) <= zone.width / 2;
        }
        case "cone":
            return dist <= zone.size && Math.abs(facing) <= zone.spread / 2;
        case "halfCircle":
            return dist <= zone.size && Math.abs(facing) <= Math.PI / 2;
        case "ring":
            return (
                dist <= zone.size &&
                dist >= zone.size - zone.width &&
                Math.abs(facing) > zone.gap / 2
            );
    }
}

export const anyZoneContains = (zones: readonly Zone[], p: Point): boolean =>
    zones.some((zone) => zoneContains(zone, p));

/**
 * The zones a move lays down, from the enemy at `self` aimed at `target`.
 * `random` places scattered circles and a ring's gap (tests pass a fixed one).
 */
export function zonesFor(
    def: SignatureAbilityDef,
    self: Point,
    target: Point,
    random: () => number = Math.random
): Zone[] {
    const angle = Math.atan2(target.y - self.y, target.x - self.x);
    const base: Zone = {
        shape: "circle",
        origin: { ...self },
        angle,
        size: def.size,
        width: def.width ?? DEFAULT_LINE_WIDTH,
        spread: (def.spread ?? DEFAULT_CONE_SPREAD) * DEG,
        gap: (def.gap ?? DEFAULT_RING_GAP) * DEG,
    };
    switch (def.shape) {
        case "circle": {
            if (def.at !== "target") return [base];
            const count = def.count ?? 1;
            // The first circle sits on the target; the rest scatter near it.
            return Array.from({ length: count }, (_, i) => {
                const a = random() * Math.PI * 2;
                const r = i === 0 ? 0 : def.size * (1.2 + random());
                return {
                    ...base,
                    origin: { x: target.x + Math.cos(a) * r, y: target.y + Math.sin(a) * r },
                };
            });
        }
        case "line":
        case "cone":
        case "halfCircle":
            return [{ ...base, shape: def.shape }];
        case "ring":
            return [
                {
                    ...base,
                    shape: "ring",
                    width: def.width ?? DEFAULT_RING_WIDTH,
                    angle: random() * Math.PI * 2,
                },
            ];
        case "fan": {
            const count = def.count ?? 3;
            const step = (def.spread ?? DEFAULT_FAN_SPREAD) * DEG;
            return Array.from({ length: count }, (_, i) => ({
                ...base,
                shape: "line" as const,
                angle: angle + (i - (count - 1) / 2) * step,
            }));
        }
    }
}

/**
 * How far the target may be for the move to start: `reach`, else the zone's
 * size, or the enemy's attack range for a zone thrown at the target.
 */
export const reachOf = (def: SignatureAbilityDef, attackRange: number): number =>
    def.reach ?? (def.at === "target" ? Math.max(attackRange, def.size) : def.size);
