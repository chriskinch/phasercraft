import { GameObjects, Math as PhaserMath } from "phaser";
import type { Scene } from "phaser";
import { setDepthIfChanged } from "@helpers/setDepthIfChanged";
import { beamIntersectsBody } from "@entities/Spells/beamGeometry";

export interface ProjectileTarget {
    x: number;
    y: number;
    alive?: boolean;
}

// A target a piercing projectile can pass through: hit when its body bounds
// (an Arcade body: top-left x/y plus size) touch the projectile's path.
export interface PierceTarget extends ProjectileTarget {
    body?: { x: number; y: number; width: number; height: number } | null;
}

// A piercing projectile homes on its target as usual, but hits every target
// its path touches on the way (each once), flies on through its target in a
// straight line for `throughPx`, then despawns.
export interface ProjectilePierce {
    targets(): readonly PierceTarget[];
    throughPx: number;
    // Most targets besides the homing one it may hit; the projectile ends
    // once that many are hit and the homing target has landed. Unlimited
    // when omitted.
    maxExtra?: number;
    // Each target other than the homing one the path touches.
    onPierce(target: PierceTarget): void;
}

export interface ProjectileOptions {
    scene: Scene;
    x: number;
    y: number;
    key: string;
    frame?: string | number;
    speed: number;
    target: ProjectileTarget;
    onImpact: (target: ProjectileTarget) => void;
    pierce?: ProjectilePierce;
}

// Homing projectile: re-acquires its target's position every frame and
// applies the impact callback on arrival, so damage lands when the visual
// does. If the target dies mid-flight it flies on to the last known position
// and despawns without applying anything (a piercing one flies on through). No external listeners or timers —
// the update-list preUpdate drives it and destroy() releases everything.
class Projectile extends GameObjects.Sprite {
    private speed: number;
    private homingTarget: ProjectileTarget;
    private onImpact: (target: ProjectileTarget) => void;
    private lastKnown: { x: number; y: number };
    private pierce?: ProjectilePierce;
    // Pierce only: the targets already hit, and, once past the homing
    // target, the straight-line heading and the distance still to fly.
    private pierced = new Set<ProjectileTarget>();
    private through: { angle: number; remaining: number } | null = null;
    private extraHits = 0;

    constructor({ scene, x, y, key, frame, speed, target, onImpact, pierce }: ProjectileOptions) {
        super(scene, x, y, key, frame);
        this.speed = speed;
        this.homingTarget = target;
        this.onImpact = onImpact;
        this.lastKnown = { x: target.x, y: target.y };
        this.pierce = pierce;
        scene.add.existing(this);
        this.setDepth(this.y);
    }

    preUpdate(time: number, delta: number): void {
        super.preUpdate(time, delta);
        this.tick(delta);
    }

    // Homing step, separated from preUpdate so tests can drive it against a
    // constructor-free fake without booting Phaser's animation system.
    tick(delta: number): void {
        if (this.through) {
            this.flyThrough(delta);
            return;
        }
        const target = this.homingTarget;
        const live = target.alive !== false;
        if (live) {
            this.lastKnown.x = target.x;
            this.lastKnown.y = target.y;
        }

        const step = this.speed * (delta / 1000);
        const distance = PhaserMath.Distance.Between(
            this.x,
            this.y,
            this.lastKnown.x,
            this.lastKnown.y
        );
        const angle =
            distance > 0
                ? Math.atan2(this.lastKnown.y - this.y, this.lastKnown.x - this.x)
                : (this.rotation ?? 0);

        if (distance <= step) {
            if (this.pierce) {
                this.moveTo(this.lastKnown.x, this.lastKnown.y, angle);
                if (live) this.hit(target);
                // Flies on through, even when the target died mid-flight.
                this.through = { angle, remaining: this.pierce.throughPx };
                if (this.through.remaining <= 0 || this.spent()) this.destroy();
                return;
            }
            if (live) this.onImpact(target);
            this.destroy();
            return;
        }

        this.moveTo(this.x + Math.cos(angle) * step, this.y + Math.sin(angle) * step, angle);
    }

    // Past the homing target: straight on until `throughPx` is flown.
    private flyThrough(delta: number): void {
        const through = this.through!;
        const step = Math.min(this.speed * (delta / 1000), through.remaining);
        through.remaining -= step;
        this.moveTo(
            this.x + Math.cos(through.angle) * step,
            this.y + Math.sin(through.angle) * step,
            through.angle
        );
        if (through.remaining <= 0 || this.spent()) this.destroy();
    }

    // Pierce cap reached and the homing target hit: nothing left to do.
    private spent(): boolean {
        const max = this.pierce?.maxExtra;
        return max !== undefined && this.extraHits >= max && this.pierced.has(this.homingTarget);
    }

    // Moves to (x, y); a piercing projectile hits each live target whose body
    // the path from its old position touches.
    private moveTo(x: number, y: number, angle: number): void {
        const from = { x: this.x, y: this.y };
        this.x = x;
        this.y = y;
        this.setRotation(angle);
        setDepthIfChanged(this, this.y);
        if (!this.pierce) return;
        const segment = { start: from, end: { x, y } };
        const max = this.pierce.maxExtra;
        let candidates = this.pierce.targets();
        // A capped pierce spends its hits on the nearest bodies first.
        if (max !== undefined)
            candidates = [...candidates].sort(
                (a, b) =>
                    PhaserMath.Distance.Between(from.x, from.y, a.x, a.y) -
                    PhaserMath.Distance.Between(from.x, from.y, b.x, b.y)
            );
        for (const target of candidates) {
            if (max !== undefined && target !== this.homingTarget && this.extraHits >= max)
                continue;
            if (
                target.alive !== false &&
                target.body &&
                !this.pierced.has(target) &&
                beamIntersectsBody(segment, target.body)
            )
                this.hit(target);
        }
    }

    // Pierce: each target is hit once; the homing one takes the impact.
    private hit(target: ProjectileTarget): void {
        if (this.pierced.has(target)) return;
        this.pierced.add(target);
        if (target === this.homingTarget) this.onImpact(target);
        else {
            this.extraHits++;
            this.pierce?.onPierce(target);
        }
    }
}

export default Projectile;
