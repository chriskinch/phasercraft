import { describe, expect, it } from "vitest";
import { newRoleMemory, planRole, type RoleFighter, type PlanContext } from "./plan";
import {
    RANGED_KEEP,
    RANGED_RETREAT_DELAY_MS,
    SUPPORT_BEHIND,
    SUPPORT_FLEE_COOLDOWN_MS,
    SUPPORT_FLEE_MS,
} from "./roles";

const dist = (a: { x: number; y: number }, b: { x: number; y: number }) =>
    Math.hypot(a.x - b.x, a.y - b.y);

function fighter(role: RoleFighter["role"], x: number, y: number, target: object): RoleFighter {
    return {
        role,
        x,
        y,
        attack_radius: role === "ranged" || role === "support" ? 120 : 40,
        target,
        alive: true,
    };
}

function ctx(peers: RoleFighter[], over: Partial<PlanContext> = {}): PlanContext {
    return { now: 0, peers, targeted: false, memory: newRoleMemory(), ...over };
}

describe("planRole", () => {
    it("sends 3 melee enemies to contact and holds a 4th just outside", () => {
        const player = { x: 0, y: 0 };
        const group = [0, 1, 2, 3].map((i) => fighter("brute", 30 + i, 0, player));
        const plans = group.map((e) => planRole(e, player, ctx(group)));
        const contact = plans.filter((p) => dist(p.goal, player) < 40);
        expect(contact).toHaveLength(1); // the other two walk round first
        const fourth = plans[3]!;
        expect(dist(fourth.goal, player)).toBeCloseTo(40 + 50);
        expect(fourth.state).toBe("holding");
    });

    it("walks a melee enemy round the target rather than through it", () => {
        const player = { x: 0, y: 0 };
        const group = [0, 1].map(() => fighter("skirmisher", 100, 0, player));
        planRole(group[0]!, player, ctx(group));
        const plan = planRole(group[1]!, player, ctx(group));
        expect(plan.state).toBe("chasing");
        // A step round the ring, not into the player.
        expect(dist(plan.goal, player)).toBeGreaterThan(40);
    });

    it("puts a brute between the target and its supports", () => {
        const player = { x: 0, y: 0 };
        const brute = fighter("brute", 100, 40, player);
        const support = fighter("support", 200, 0, player);
        const plan = planRole(brute, player, ctx([brute, support]));
        expect(plan.goal.x).toBeGreaterThan(0);
        expect(Math.abs(plan.goal.y)).toBeLessThan(1);
    });

    it("keeps a ranged enemy at its range, spread from other ranged", () => {
        const player = { x: 0, y: 0 };
        const a = fighter("ranged", 50, 0, player);
        const b = fighter("ranged", 50, 1, player);
        const plan = planRole(a, player, ctx([a, b]));
        expect(dist(plan.goal, player)).toBeCloseTo(120 * RANGED_KEEP);
        expect(plan.goal.y).toBeLessThan(0); // pushed away from b
    });

    it("lets the player catch a settled ranged enemy before it backs off", () => {
        const player = { x: 0, y: 0 };
        const imp = fighter("ranged", 120 * RANGED_KEEP, 0, player);
        const memory = newRoleMemory();
        planRole(imp, player, ctx([imp], { now: 1000, memory })); // settled at range
        imp.x = 40; // the player walks up on it
        const stand = planRole(imp, player, ctx([imp], { now: 1100, memory }));
        expect(stand.goal).toEqual({ x: 40, y: 0 });
        expect(stand.state).toBe("attacking");
        const still = planRole(
            imp,
            player,
            ctx([imp], { now: 1100 + RANGED_RETREAT_DELAY_MS - 1, memory })
        );
        expect(still.goal).toEqual({ x: 40, y: 0 });
        const back = planRole(
            imp,
            player,
            ctx([imp], { now: 1100 + RANGED_RETREAT_DELAY_MS, memory })
        );
        expect(dist(back.goal, player)).toBeCloseTo(120 * RANGED_KEEP);
    });

    it("backs a ranged enemy that starts close straight off", () => {
        const player = { x: 0, y: 0 };
        const imp = fighter("ranged", 40, 0, player);
        const plan = planRole(imp, player, ctx([imp], { now: 1000 }));
        expect(dist(plan.goal, player)).toBeCloseTo(120 * RANGED_KEEP);
    });

    it("darts a skirmisher the same way whatever the clock reads when it starts", () => {
        const depths = (start: number) => {
            const player = { x: 0, y: 0 };
            const ghoul = fighter("skirmisher", 30, 0, player);
            const memory = { ...newRoleMemory(), phase: 0.25 };
            return [0, 300, 700, 1100].map((dt) =>
                dist(
                    planRole(ghoul, player, ctx([ghoul], { now: start + dt, memory })).goal,
                    player
                )
            );
        };
        const a = depths(1000);
        const b = depths(987_654);
        a.forEach((d, i) => expect(b[i]).toBeCloseTo(d));
    });

    it("stands a support behind the nearest brute", () => {
        const player = { x: 0, y: 0 };
        const brute = fighter("brute", 40, 0, player);
        const support = fighter("support", 60, 60, player);
        const plan = planRole(support, player, ctx([brute, support]));
        expect(plan.goal.x).toBeCloseTo(40 + SUPPORT_BEHIND);
        expect(plan.goal.y).toBeCloseTo(0);
        expect(plan.state).toBe("holding");
    });

    it("fights from range when a support has no brute", () => {
        const player = { x: 0, y: 0 };
        const support = fighter("support", 60, 0, player);
        const plan = planRole(support, player, ctx([support]));
        expect(dist(plan.goal, player)).toBeCloseTo(120 * RANGED_KEEP);
    });

    it("flees a targeted support for a burst, then not again until its cooldown", () => {
        const player = { x: 0, y: 0 };
        const support = fighter("support", 100, 0, player);
        const memory = newRoleMemory();
        const first = planRole(support, player, ctx([support], { targeted: true, memory }));
        expect(first.state).toBe("fleeing");
        expect(first.goal.x).toBeCloseTo(250);
        const after = planRole(
            support,
            player,
            ctx([support], { targeted: true, memory, now: SUPPORT_FLEE_MS + 1 })
        );
        expect(after.state).not.toBe("fleeing");
        const later = planRole(
            support,
            player,
            ctx([support], {
                targeted: true,
                memory,
                now: SUPPORT_FLEE_MS + SUPPORT_FLEE_COOLDOWN_MS + 1,
            })
        );
        expect(later.state).toBe("fleeing");
    });

    it("ignores dead peers and peers fighting someone else", () => {
        const player = { x: 0, y: 0 };
        const minion = { x: 500, y: 0 };
        const brute = { ...fighter("brute", 40, 0, minion) };
        const dead = { ...fighter("brute", 40, 0, player), alive: false };
        const support = fighter("support", 60, 0, player);
        const plan = planRole(support, player, ctx([brute, dead, support]));
        expect(dist(plan.goal, player)).toBeCloseTo(120 * RANGED_KEEP);
    });
});
