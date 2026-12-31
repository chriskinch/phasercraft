import type { Point } from "./spawnGeometry";
import type { Rect } from "./walkability";

const BUCKET = 128;
const CLEARANCE = 0.5;

interface Entry {
    id: number;
    cost: number;
}

class MinHeap {
    private items: Entry[] = [];

    push(entry: Entry): void {
        let i = this.items.length;
        this.items.push(entry);
        while (i > 0) {
            const parent = (i - 1) >> 1;
            if (this.items[parent]!.cost <= entry.cost) break;
            this.items[i] = this.items[parent]!;
            i = parent;
        }
        this.items[i] = entry;
    }

    pop(): Entry | undefined {
        const first = this.items[0];
        const last = this.items.pop();
        if (!last || !this.items.length) return first;
        let i = 0;
        while (i * 2 + 1 < this.items.length) {
            let child = i * 2 + 1;
            if (
                child + 1 < this.items.length &&
                this.items[child + 1]!.cost < this.items[child]!.cost
            )
                child++;
            if (last.cost <= this.items[child]!.cost) break;
            this.items[i] = this.items[child]!;
            i = child;
        }
        this.items[i] = last;
        return first;
    }
}

/** Fraction of a segment at which it first enters a rectangle. */
function entryTime(from: Point, to: Point, rect: Rect): number | null {
    let enter = 0;
    let exit = 1;
    for (const axis of ["x", "y"] as const) {
        const size = axis === "x" ? rect.width : rect.height;
        const delta = to[axis] - from[axis];
        if (delta === 0) {
            if (from[axis] <= rect[axis] || from[axis] >= rect[axis] + size) return null;
        } else {
            const a = (rect[axis] - from[axis]) / delta;
            const b = (rect[axis] + size - from[axis]) / delta;
            enter = Math.max(enter, Math.min(a, b));
            exit = Math.min(exit, Math.max(a, b));
            if (enter >= exit - 1e-10) return null;
        }
    }
    return enter;
}

/** Static terrain geometry, shared by all entities in one scene. */
export default class NavigationMap {
    private buckets = new Map<string, Rect[]>();

    constructor(
        private bounds: Rect,
        obstacles: readonly Rect[]
    ) {
        for (const rect of obstacles) this.addObstacle(rect);
    }

    /** Adds a solid rectangle after the fact (a Combat lab obstacle, #1223). */
    addObstacle(rect: Rect): void {
        for (let y = Math.floor(rect.y / BUCKET); y <= (rect.y + rect.height) / BUCKET; y++) {
            for (let x = Math.floor(rect.x / BUCKET); x <= (rect.x + rect.width) / BUCKET; x++) {
                const key = `${x},${y}`;
                const bucket = this.buckets.get(key) ?? [];
                bucket.push(rect);
                this.buckets.set(key, bucket);
            }
        }
    }

    // Plan for the origin while sweeping the full body, including its feet
    // offset. A small margin keeps Arcade away from numerical edge contacts.
    private expanded(rect: Rect, body: Rect, start: Point, goal: Point): Rect {
        const physical = {
            x: rect.x - body.x - body.width,
            y: rect.y - body.y - body.height,
            width: rect.width + body.width,
            height: rect.height + body.height,
        };
        const padded = {
            x: physical.x - CLEARANCE,
            y: physical.y - CLEARANCE,
            width: physical.width + CLEARANCE * 2,
            height: physical.height + CLEARANCE * 2,
        };
        // A physically valid start/goal may already touch a wall. Do not let
        // the optional clearance shell trap it or reject its destination.
        for (const point of [start, goal]) {
            if (
                entryTime(point, point, padded) !== null &&
                entryTime(point, point, physical) === null
            )
                return physical;
        }
        return padded;
    }

    private limits(body: Rect): Rect {
        return {
            x: this.bounds.x - body.x,
            y: this.bounds.y - body.y,
            width: this.bounds.width - body.width,
            height: this.bounds.height - body.height,
        };
    }

    private inside(point: Point, limits: Rect): boolean {
        return (
            point.x >= limits.x &&
            point.y >= limits.y &&
            point.x <= limits.x + limits.width &&
            point.y <= limits.y + limits.height
        );
    }

    private candidates(from: Point, to: Point, body: Rect): Set<Rect> {
        const seen = new Set<Rect>();
        const steps = Math.ceil(
            Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y)) / BUCKET
        );
        // Sweep small bucket rectangles along the segment, rather than visiting
        // every bucket inside a long diagonal's bounding rectangle.
        for (let i = 0; i <= steps; i++) {
            const t = steps === 0 ? 0 : i / steps;
            const nextT = steps === 0 ? 0 : Math.min(1, (i + 1) / steps);
            const x = from.x + (to.x - from.x) * t;
            const y = from.y + (to.y - from.y) * t;
            const nextX = from.x + (to.x - from.x) * nextT;
            const nextY = from.y + (to.y - from.y) * nextT;
            const left = Math.floor((Math.min(x, nextX) + body.x - CLEARANCE) / BUCKET);
            const right = Math.floor(
                (Math.max(x, nextX) + body.x + body.width + CLEARANCE) / BUCKET
            );
            const top = Math.floor((Math.min(y, nextY) + body.y - CLEARANCE) / BUCKET);
            const bottom = Math.floor(
                (Math.max(y, nextY) + body.y + body.height + CLEARANCE) / BUCKET
            );
            for (let by = top; by <= bottom; by++) {
                for (let bx = left; bx <= right; bx++) {
                    for (const rect of this.buckets.get(`${bx},${by}`) ?? []) seen.add(rect);
                }
            }
        }
        return seen;
    }

    private obstruction(
        from: Point,
        to: Point,
        body: Rect,
        expand: (rect: Rect) => Rect
    ): { time: number; obstacle?: Rect } {
        let time = 1;
        let obstacle: Rect | undefined;
        const limits = this.limits(body);
        for (const axis of ["x", "y"] as const) {
            const end = limits[axis] + (axis === "x" ? limits.width : limits.height);
            if (to[axis] < limits[axis])
                time = Math.min(time, (limits[axis] - from[axis]) / (to[axis] - from[axis]));
            if (to[axis] > end) time = Math.min(time, (end - from[axis]) / (to[axis] - from[axis]));
        }
        for (const rect of this.candidates(from, to, body)) {
            const entry = entryTime(from, to, expand(rect));
            if (entry !== null && entry < time) {
                time = entry;
                obstacle = rect;
            }
        }
        return { time: Math.max(0, time), obstacle };
    }

    /** First obstruction on a swept straight line; 1 means clear. */
    firstHit(from: Point, to: Point, body: Rect): number {
        return this.obstruction(from, to, body, (rect) => this.expanded(rect, body, from, to)).time;
    }

    /**
     * Lazy visibility graph: solve the shortest route around known blockers,
     * then reveal any additional blockers that route meets. A validated route
     * is globally shortest: undiscovered obstacles can only make it longer.
     * Work/storage depend on relevant collider corners, not the world's area.
     */
    findPath(from: Point, to: Point, body: Rect): Point[] {
        const expand = (rect: Rect) => this.expanded(rect, body, from, to);
        const first = this.obstruction(from, to, body, expand);
        if (first.time === 1) return [{ ...to }];
        const fallback = () => {
            const distance = Math.hypot(to.x - from.x, to.y - from.y) || 1;
            const t = Math.max(0, first.time - 0.001 / distance);
            return [{ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t }];
        };
        const limits = this.limits(body);
        if (!this.inside(to, limits) || this.obstruction(to, to, body, expand).time < 1)
            return fallback();
        const known = new Map<Rect, Rect>();
        if (first.obstacle) known.set(first.obstacle, expand(first.obstacle));
        while (known.size) {
            const obstacles = [...known.values()];
            const points: Point[] = [from, to];
            const unique = new Set<string>();
            for (const rect of obstacles) {
                for (const x of [rect.x, rect.x + rect.width]) {
                    for (const y of [rect.y, rect.y + rect.height]) {
                        const point = { x, y };
                        const key = `${x},${y}`;
                        if (
                            unique.has(key) ||
                            !this.inside(point, limits) ||
                            obstacles.some((other) => entryTime(point, point, other) !== null)
                        )
                            continue;
                        unique.add(key);
                        points.push(point);
                    }
                }
            }
            const costs = new Float64Array(points.length).fill(Infinity);
            const previous = new Int32Array(points.length).fill(-1);
            const closed = new Uint8Array(points.length);
            const open = new MinHeap();
            const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
            costs[0] = 0;
            open.push({ id: 0, cost: distance(from, to) });
            let found = false;
            let entry: Entry | undefined;
            while ((entry = open.pop())) {
                const id = entry.id;
                if (closed[id]) continue;
                if (id === 1) {
                    found = true;
                    break;
                }
                closed[id] = 1;
                for (let next = 1; next < points.length; next++) {
                    if (closed[next]) continue;
                    const cost = costs[id]! + distance(points[id]!, points[next]!);
                    if (cost >= costs[next]!) continue;
                    if (
                        obstacles.some(
                            (rect) => entryTime(points[id]!, points[next]!, rect) !== null
                        )
                    )
                        continue;
                    costs[next] = cost;
                    previous[next] = id;
                    open.push({ id: next, cost: cost + distance(points[next]!, to) });
                }
            }
            if (!found) return fallback();
            const path: Point[] = [];
            for (let id = 1; id !== 0; id = previous[id]!) path.push(points[id]!);
            path.reverse();
            let start = from;
            let revealed = false;
            for (const point of path) {
                const hit = this.obstruction(start, point, body, expand);
                if (hit.obstacle && !known.has(hit.obstacle)) {
                    known.set(hit.obstacle, expand(hit.obstacle));
                    revealed = true;
                }
                start = point;
            }
            if (!revealed) return path.map((point) => ({ ...point }));
        }
        return fallback();
    }
}
