import {
    CONTACT_DEPTH,
    DART_PERIOD_MS,
    DART_RANGE,
    FLANK_STEP_DEG,
    RANGED_KEEP,
    RANGED_SPREAD_DEG,
    SUPPORT_BEHIND,
    SUPPORT_BRUTE_RANGE,
    SUPPORT_FLEE_COOLDOWN_MS,
    SUPPORT_FLEE_DISTANCE,
    SUPPORT_FLEE_MS,
    WAIT_GAP,
    type Role,
    type RoleState,
} from "./roles";
import { angleDiff, slotsFor } from "./surround";

// Where an enemy in a role wants to stand this frame (#1174). Pure apart from
// the target's slot book and the enemy's own flee memory, so it is unit tested
// without Phaser. Enemy.steer walks it there.

export interface Point {
    x: number;
    y: number;
}

/** What planning needs from an enemy. */
export interface RoleFighter extends Point {
    role: Role | null;
    /** How close it must be to hit (attack_radius). */
    attack_radius: number;
    /** Who it fights: the player or a minion. */
    target: unknown;
    alive: boolean;
}

/** Per-enemy state the support's flee keeps between frames. */
export interface RoleMemory {
    fleeUntil: number;
    fleeReadyAt: number;
    fleeTo: number;
    /** A per-enemy phase (0-1), so skirmishers don't dart in step. */
    phase: number;
}

export const newRoleMemory = (): RoleMemory => ({
    fleeUntil: 0,
    fleeReadyAt: 0,
    fleeTo: 0,
    phase: Math.random(),
});

export interface Plan {
    goal: Point;
    state: RoleState;
}

export interface PlanContext {
    now: number;
    /** The live enemies it might fight beside (it may be among them). */
    peers: Iterable<RoleFighter>;
    /** True while the player has it selected. */
    targeted: boolean;
    memory: RoleMemory;
}

const RAD = Math.PI / 180;
// "In contact": within reach, with the slack the specs allow.
export const CONTACT_SLACK = 16;

const dist = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);
const bearing = (from: Point, to: Point): number => Math.atan2(to.y - from.y, to.x - from.x);
const at = (from: Point, angle: number, radius: number): Point => ({
    x: from.x + Math.cos(angle) * radius,
    y: from.y + Math.sin(angle) * radius,
});

function sameFight(enemy: RoleFighter, peer: RoleFighter): boolean {
    return peer !== enemy && peer.alive && peer.target === enemy.target;
}

export function planRole(enemy: RoleFighter, target: Point, ctx: PlanContext): Plan {
    switch (enemy.role) {
        case "brute":
        case "skirmisher":
            return planMelee(enemy, target, ctx);
        case "support":
            return planSupport(enemy, target, ctx);
        default:
            return planRanged(enemy, target, ctx);
    }
}

function planMelee(enemy: RoleFighter, target: Point, ctx: PlanContext): Plan {
    const reach = enemy.attack_radius;
    const side = bearing(target, enemy);
    const range = dist(enemy, target);
    // A brute would rather stand between the target and its supports.
    let preferred = side;
    if (enemy.role === "brute") {
        let sx = 0;
        let sy = 0;
        let n = 0;
        for (const peer of ctx.peers)
            if (
                peer.role === "support" &&
                sameFight(enemy, peer) &&
                dist(peer, enemy) <= SUPPORT_BRUTE_RANGE
            ) {
                sx += peer.x;
                sy += peer.y;
                n++;
            }
        if (n) preferred = bearing(target, { x: sx / n, y: sy / n });
    }

    const slot = slotsFor(target as object).claim(enemy, preferred, ctx.now);
    if (slot === null) {
        // Every slot taken: circle just outside, on its own side, and wait.
        const hold = reach + WAIT_GAP;
        return {
            goal: at(target, side, hold),
            state: range <= hold + 20 ? "holding" : "chasing",
        };
    }

    const turn = angleDiff(side, slot);
    if (Math.abs(turn) > FLANK_STEP_DEG * RAD) {
        // Walk round the target to its slot rather than through it.
        return {
            goal: at(target, side + Math.sign(turn) * FLANK_STEP_DEG * RAD, reach + WAIT_GAP / 2),
            state: "chasing",
        };
    }

    let depth = CONTACT_DEPTH;
    if (enemy.role === "skirmisher") {
        const wave =
            (Math.sin((ctx.now / DART_PERIOD_MS + ctx.memory.phase) * Math.PI * 2) + 1) / 2;
        depth = DART_RANGE[0] + (DART_RANGE[1] - DART_RANGE[0]) * wave;
    }
    return {
        goal: at(target, slot, reach * depth),
        state: range <= reach + CONTACT_SLACK ? "attacking" : "chasing",
    };
}

function planRanged(enemy: RoleFighter, target: Point, ctx: PlanContext): Plan {
    const keep = enemy.attack_radius * RANGED_KEEP;
    let angle = bearing(target, enemy);
    // Spread out from other ranged enemies on the same target.
    const spread = RANGED_SPREAD_DEG * RAD;
    for (const peer of ctx.peers) {
        if (peer.role !== "ranged" || !sameFight(enemy, peer)) continue;
        const gap = angleDiff(bearing(target, peer), angle);
        if (Math.abs(gap) < spread) angle += (Math.sign(gap) || 1) * (spread - Math.abs(gap)) * 0.5;
    }
    const range = dist(enemy, target);
    return {
        goal: at(target, angle, keep),
        state: range <= enemy.attack_radius ? "attacking" : "chasing",
    };
}

function planSupport(enemy: RoleFighter, target: Point, ctx: PlanContext): Plan {
    const { memory, now } = ctx;
    const side = bearing(target, enemy);
    if (now >= memory.fleeUntil && ctx.targeted && now >= memory.fleeReadyAt) {
        memory.fleeUntil = now + SUPPORT_FLEE_MS;
        memory.fleeReadyAt = memory.fleeUntil + SUPPORT_FLEE_COOLDOWN_MS;
        memory.fleeTo = dist(enemy, target) + SUPPORT_FLEE_DISTANCE;
    }
    if (now < memory.fleeUntil) return { goal: at(target, side, memory.fleeTo), state: "fleeing" };

    let brute: RoleFighter | null = null;
    let nearest = SUPPORT_BRUTE_RANGE;
    for (const peer of ctx.peers) {
        if (peer.role !== "brute" || !sameFight(enemy, peer)) continue;
        const d = dist(peer, enemy);
        if (d <= nearest) {
            brute = peer;
            nearest = d;
        }
    }
    // No brute to hide behind: it fights from range.
    if (!brute) return planRanged(enemy, target, ctx);
    return { goal: at(brute, bearing(target, brute), SUPPORT_BEHIND), state: "holding" };
}
