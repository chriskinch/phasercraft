import { describe, it, expect, vi } from "vitest";
import Projectile from "./Projectile";
import type { PierceTarget, ProjectilePierce, ProjectileTarget } from "./Projectile";

// The homing step (tick) is pure movement logic, exercised against the real
// prototype with a constructor-free fake per the project's test convention.

interface ProjectileUnderTest {
    x: number;
    y: number;
    speed: number;
    homingTarget: ProjectileTarget;
    onImpact: ReturnType<typeof vi.fn>;
    lastKnown: { x: number; y: number };
    destroy: ReturnType<typeof vi.fn>;
    setRotation: ReturnType<typeof vi.fn>;
    setDepth: ReturnType<typeof vi.fn>;
    tick(delta: number): void;
}

function makeProjectile(target: ProjectileTarget, speed = 100): ProjectileUnderTest {
    const projectile = Object.create(Projectile.prototype) as ProjectileUnderTest;
    projectile.x = 0;
    projectile.y = 0;
    projectile.speed = speed;
    projectile.homingTarget = target;
    projectile.onImpact = vi.fn();
    projectile.lastKnown = { x: target.x, y: target.y };
    projectile.destroy = vi.fn();
    projectile.setRotation = vi.fn();
    projectile.setDepth = vi.fn();
    return projectile;
}

describe("Projectile.tick", () => {
    it("moves toward the target by speed * delta", () => {
        const projectile = makeProjectile({ x: 1000, y: 0, alive: true }, 100);

        projectile.tick(500); // 0.5s at 100px/s → 50px

        expect(projectile.x).toBeCloseTo(50);
        expect(projectile.y).toBeCloseTo(0);
        expect(projectile.onImpact).not.toHaveBeenCalled();
        expect(projectile.destroy).not.toHaveBeenCalled();
    });

    it("homes: follows the target's current position", () => {
        const target = { x: 100, y: 0, alive: true };
        const projectile = makeProjectile(target, 100);

        projectile.tick(100);
        target.y = 100; // target moves
        projectile.tick(100);

        expect(projectile.lastKnown).toEqual({ x: 100, y: 100 });
        expect(projectile.y).toBeGreaterThan(0);
    });

    it("applies the impact and destroys itself on arrival", () => {
        const target = { x: 30, y: 40, alive: true }; // 50px away
        const projectile = makeProjectile(target, 100);

        projectile.tick(600); // step 60px ≥ 50px distance

        expect(projectile.onImpact).toHaveBeenCalledWith(target);
        expect(projectile.destroy).toHaveBeenCalled();
    });

    it("flies to the last known position without impact when the target died", () => {
        const target = { x: 30, y: 40, alive: true };
        const projectile = makeProjectile(target, 100);

        target.alive = false;
        target.x = 500; // corpse moved/knocked — must not retarget
        projectile.tick(600);

        expect(projectile.lastKnown).toEqual({ x: 30, y: 40 });
        expect(projectile.onImpact).not.toHaveBeenCalled();
        expect(projectile.destroy).toHaveBeenCalled();
    });
});

// Phaser queues a display-list sort on every depth write, same value or not,
// so the per-frame y-sort only writes when the projectile's y moved.
describe("Projectile depth", () => {
    function tracked(target: ProjectileTarget) {
        const projectile = makeProjectile(target, 100);
        // The real Depth getter reads _depth; keep it in step with the fake.
        projectile.setDepth = vi.fn((depth: number) => {
            Object.assign(projectile, { _depth: depth });
            return projectile;
        });
        return projectile;
    }

    it("skips the depth write on a flat shot (y unchanged)", () => {
        const projectile = tracked({ x: 1000, y: 0, alive: true });

        projectile.tick(100);
        projectile.tick(100);

        expect(projectile.y).toBe(0);
        expect(projectile.setDepth).not.toHaveBeenCalled();
    });

    it("sorts on its new y each frame it climbs or falls", () => {
        const projectile = tracked({ x: 0, y: 1000, alive: true });

        projectile.tick(100);
        projectile.tick(100);

        const depths = projectile.setDepth.mock.calls.map(([depth]) => depth as number);
        expect(depths).toHaveLength(2);
        expect(depths[0]).toBeCloseTo(10);
        expect(depths[1]).toBeCloseTo(20);
    });
});

// Pierce (Glacial Spike): the bolt homes as usual, hits every target whose
// body its path touches (each once), then flies on through its target.
describe("Projectile pierce", () => {
    const body = (x: number, y: number) => ({ x: x - 8, y: y - 8, width: 16, height: 16 });
    const enemy = (x: number, y: number, alive = true): PierceTarget => ({
        x,
        y,
        alive,
        body: body(x, y),
    });

    function piercing(
        target: PierceTarget,
        targets: PierceTarget[],
        throughPx = 100,
        maxExtra?: number
    ) {
        const projectile = makeProjectile(target, 100) as ProjectileUnderTest & {
            pierce: ProjectilePierce;
            pierced: Set<ProjectileTarget>;
            through: null;
        };
        const onPierce = vi.fn();
        projectile.pierce = { targets: () => targets, throughPx, maxExtra, onPierce };
        projectile.pierced = new Set();
        projectile.through = null;
        (projectile as unknown as { extraHits: number }).extraHits = 0;
        return { projectile, onPierce };
    }

    const fly = (projectile: ProjectileUnderTest, frames: number) => {
        for (let i = 0; i < frames && !projectile.destroy.mock.calls.length; i++)
            projectile.tick(100); // 10px a frame
    };

    it("hits every target in its path once, the aimed one by impact", () => {
        const near = enemy(40, 0);
        const aimed = enemy(100, 0);
        const beyond = enemy(160, 0);
        const { projectile, onPierce } = piercing(aimed, [near, aimed, beyond]);

        fly(projectile, 100);

        expect(onPierce.mock.calls.map(([t]) => t)).toEqual([near, beyond]);
        expect(projectile.onImpact).toHaveBeenCalledOnce();
        expect(projectile.onImpact).toHaveBeenCalledWith(aimed);
    });

    it("with maxExtra, hits the aimed target plus only that many nearest others, then ends", () => {
        const a = enemy(40, 0);
        const b = enemy(70, 0);
        const aimed = enemy(100, 0);
        const c = enemy(130, 0);
        const d = enemy(160, 0);
        const { projectile, onPierce } = piercing(aimed, [d, c, aimed, b, a], 300, 2);

        fly(projectile, 100);

        expect(onPierce.mock.calls.map(([t]) => t)).toEqual([a, b]);
        expect(projectile.onImpact).toHaveBeenCalledOnce();
        expect(projectile.destroy).toHaveBeenCalledOnce();
        expect(projectile.x).toBeCloseTo(100);
    });

    it("with maxExtra, spends extras past the aimed target and then ends", () => {
        const aimed = enemy(100, 0);
        const c = enemy(130, 0);
        const d = enemy(160, 0);
        const e = enemy(190, 0);
        const { projectile, onPierce } = piercing(aimed, [aimed, c, d, e], 300, 2);

        fly(projectile, 100);

        expect(onPierce.mock.calls.map(([t]) => t)).toEqual([c, d]);
        expect(projectile.destroy).toHaveBeenCalledOnce();
    });

    it("flies on through its target for throughPx, then despawns", () => {
        const aimed = enemy(100, 0);
        const { projectile } = piercing(aimed, [aimed], 50);

        fly(projectile, 100);

        expect(projectile.x).toBeCloseTo(150);
        expect(projectile.y).toBeCloseTo(0);
        expect(projectile.destroy).toHaveBeenCalledOnce();
    });

    it("misses targets off its path, past its range, or dead", () => {
        const aimed = enemy(100, 0);
        const off = enemy(50, 40);
        const far = enemy(300, 0);
        const dead = enemy(60, 0, false);
        const { projectile, onPierce } = piercing(aimed, [aimed, off, far, dead], 100);

        fly(projectile, 100);

        expect(onPierce).not.toHaveBeenCalled();
        expect(projectile.onImpact).toHaveBeenCalledOnce();
    });

    it("still pierces on through when its target died mid-flight", () => {
        const aimed = enemy(100, 0);
        const beyond = enemy(160, 0);
        const { projectile, onPierce } = piercing(aimed, [beyond]);

        aimed.alive = false;
        fly(projectile, 100);

        expect(projectile.onImpact).not.toHaveBeenCalled();
        expect(onPierce).toHaveBeenCalledWith(beyond);
    });

    it("without pierce, stops at its target and passes others by", () => {
        const near = enemy(40, 0);
        const aimed = enemy(100, 0);
        const projectile = makeProjectile(aimed, 100);

        fly(projectile, 100);

        expect(projectile.onImpact).toHaveBeenCalledOnce();
        expect(projectile.onImpact).toHaveBeenCalledWith(aimed);
        expect(projectile.onImpact).not.toHaveBeenCalledWith(near);
        expect(projectile.x).toBeCloseTo(90);
    });
});
