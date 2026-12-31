import type { GameObjects } from "phaser";
import type { Connects, SignatureAbilityDef } from "@/types/game";
import type { GameSceneLike } from "@/types/scene";
import type { Point } from "./zones";

// How a signature move reaches its target (#1223, combat epic #1167). A body
// move hits by touching the target while it charges, a weapon move by reach
// from where the enemy stands with no wall between, a projectile by meeting
// the target on its line before anything solid, a lob by landing on the zone
// over whatever stands between, and an area move by the zone alone.

/** The move's connection type: its own, else body for a charge, else area. */
export const connectsOf = (def: SignatureAbilityDef): Connects =>
    def.connects ?? (def.charge ? "body" : "area");

// A point-sized probe for line-of-sight checks against the terrain.
const PROBE = { x: -1, y: -1, width: 2, height: 2 };

/** True when nothing solid stands on the straight line from `a` to `b`. */
export function lineClear(scene: GameSceneLike, a: Point, b: Point): boolean {
    return !scene.navigation || scene.navigation.firstHit(a, b, PROBE) >= 1;
}

/**
 * How far a point lies from a run from `a` to `b`, or Infinity when it is
 * behind `a`: a charge never hits what it runs away from.
 */
export function runDistance(p: Point, a: Point, b: Point): number {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    if ((p.x - a.x) * dx + (p.y - a.y) * dy < 0) return Infinity;
    return segmentDistance(p, a, b);
}

/** How far a point lies from the segment `a`–`b`. */
export function segmentDistance(p: Point, a: Point, b: Point): number {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len2 = dx * dx + dy * dy;
    const t =
        len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
    return Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t));
}

export const PROJECTILE_SPEED = 600;
export const LOB_FLIGHT_MS = 450;
// How close a projectile must pass to a target's centre to hit it, in px.
export const PROJECTILE_REACH = 22;
const LOB_ARC = 60;
const SHOT_DEPTH = 5;

export interface ShotSpec {
    kind: "projectile" | "lob";
    /** The launching enemy, for the Combat lab's view of shots in flight. */
    owner: object;
    from: Point;
    to: Point;
    /**
     * Projectile: asked each step for the first target whose centre the shot
     * passed within reach of on the segment it flew; true ends the shot.
     */
    meet?: (a: Point, b: Point) => boolean;
    /** Lob: called once where it lands. */
    land?: () => void;
}

export interface Shot extends Point {
    readonly kind: ShotSpec["kind"];
    readonly owner: object;
    readonly done: boolean;
    stop(): void;
}

const flying = new WeakMap<object, Set<Shot>>();

/** Signature-move projectiles and lobs in flight in a scene. */
export function shotsIn(scene: object): Shot[] {
    return [...(flying.get(scene) ?? [])];
}

/**
 * Launches a projectile or lob, stepped on the scene's update event and timed
 * on its loop clock, like the moves themselves.
 */
export function launchShot(scene: GameSceneLike, spec: ShotSpec): Shot {
    const set = flying.get(scene) ?? new Set<Shot>();
    flying.set(scene, set);
    const length = Math.hypot(spec.to.x - spec.from.x, spec.to.y - spec.from.y);
    const durationMs =
        spec.kind === "lob" ? LOB_FLIGHT_MS : Math.max(1, (length / PROJECTILE_SPEED) * 1000);
    let started: number | null = null;
    let at: Point = { ...spec.from };
    let done = false;
    const add = (scene as { add?: { graphics?: () => GameObjects.Graphics } }).add;
    const art = add?.graphics?.() ?? null;
    art?.setDepth(SHOT_DEPTH);

    const draw = (lift: number): void => {
        if (!art) return;
        art.clear();
        if (spec.kind === "lob") {
            art.fillStyle(0x000000, 0.25).fillEllipse(at.x, at.y + 4, 14, 6);
            art.fillStyle(0x3d2a18, 1).fillCircle(at.x, at.y - lift, 7);
        } else {
            art.fillStyle(0xff9a2e, 1).fillRect(at.x - 5, at.y - 5, 10, 10);
            art.fillStyle(0xffd23f, 1).fillRect(at.x - 2, at.y - 2, 4, 4);
        }
    };

    const stop = (): void => {
        if (done) return;
        done = true;
        scene.events?.off("update", step);
        scene.events?.off("shutdown", stop);
        set.delete(shot);
        art?.destroy();
    };

    const step = (time: number): void => {
        if (done) return;
        if (started === null) started = time;
        const t = Math.min(1, (time - started) / durationMs);
        const next = {
            x: spec.from.x + (spec.to.x - spec.from.x) * t,
            y: spec.from.y + (spec.to.y - spec.from.y) * t,
        };
        if (spec.kind === "lob") {
            at = next;
            draw(Math.sin(t * Math.PI) * LOB_ARC);
            if (t >= 1) {
                stop();
                spec.land?.();
            }
            return;
        }
        // Walls, trees and lab obstacles stop a projectile where it meets them.
        const clear = scene.navigation ? scene.navigation.firstHit(at, next, PROBE) : 1;
        const end =
            clear < 1
                ? { x: at.x + (next.x - at.x) * clear, y: at.y + (next.y - at.y) * clear }
                : next;
        const from = at;
        at = end;
        if (spec.meet?.(from, end) || clear < 1 || t >= 1) {
            stop();
            return;
        }
        draw(0);
    };

    const shot: Shot = {
        kind: spec.kind,
        owner: spec.owner,
        get x() {
            return at.x;
        },
        get y() {
            return at.y;
        },
        get done() {
            return done;
        },
        stop,
    };
    set.add(shot);
    scene.events.on("update", step);
    scene.events.once?.("shutdown", stop);
    draw(0);
    return shot;
}
