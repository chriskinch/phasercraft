import { GameObjects, Scenes } from "phaser";
import type { Scene, Time } from "phaser";
import type Enemy from "@entities/Enemy/Enemy";
import Projectile from "@entities/Weapons/Projectile";

export interface TurretOptions {
    scene: Scene;
    x: number;
    y: number;
    owner: GameObjects.GameObject;
    constructs: GameObjects.Group;
    enemies: GameObjects.Group;
    key: string;
    frame?: string | number;
    /** Lifespan in seconds; cadence in milliseconds; range in world pixels. */
    lifespan: number;
    cadence: number;
    range: number;
    projectile: { key: string; frame?: string | number; speed: number };
    /** Visual launch point relative to the placement point; range still measures from the placement point. */
    muzzle?: { x: number; y: number };
    onImpact: (enemy: Enemy) => void;
    tags?: readonly string[];
}

/** Stationary, non-blocking allied construct. Payload and balance belong to its caller. */
export default class Turret extends GameObjects.Sprite {
    readonly owner: GameObjects.GameObject;
    private readonly tags: ReadonlySet<string>;
    private readonly options: TurretOptions;
    private fireTimer?: Time.TimerEvent;
    private lifespanTimer?: Time.TimerEvent;
    private shots = new Set<Projectile>();
    private cleaned = false;

    constructor(options: TurretOptions) {
        super(options.scene, options.x, options.y, options.key, options.frame);
        this.options = options;
        this.owner = options.owner;
        this.tags = new Set(["construct", "turret", ...(options.tags ?? [])]);
        options.scene.add.existing(this);
        this.setDepth(this.y);
        options.constructs.add(this);
        this.once(GameObjects.Events.DESTROY, this.cleanup, this);
        options.scene.events.once(Scenes.Events.SHUTDOWN, this.cleanup, this);
        this.owner.once(GameObjects.Events.DESTROY, this.destroy, this);
        this.lifespanTimer = options.scene.time.delayedCall(options.lifespan * 1000, () =>
            this.destroy()
        );
        this.fireTimer = options.scene.time.addEvent({
            delay: options.cadence,
            loop: true,
            callback: this.fire,
            callbackScope: this,
        });
    }

    hasTag(tag: string): boolean {
        return this.tags.has(tag);
    }

    nearestEnemy(): Enemy | undefined {
        let nearest: Enemy | undefined;
        let best = this.options.range ** 2;
        for (const child of this.options.enemies.getChildren()) {
            const enemy = child as Enemy;
            if (!enemy.active || !enemy.alive || enemy.state !== "spawned") continue;
            const distance = (enemy.x - this.x) ** 2 + (enemy.y - this.y) ** 2;
            if (distance <= best && (!nearest || distance < best)) {
                nearest = enemy;
                best = distance;
            }
        }
        return nearest;
    }

    fire(): void {
        if (this.cleaned || !this.active) return;
        const target = this.nearestEnemy();
        if (!target) return;
        const shot = new Projectile({
            ...this.options.projectile,
            scene: this.scene,
            x: this.x + (this.options.muzzle?.x ?? 0),
            y: this.y + (this.options.muzzle?.y ?? 0),
            target,
            onImpact: () => {
                if (!this.cleaned && target.active && target.alive && target.state === "spawned")
                    this.options.onImpact(target);
            },
        });
        this.shots.add(shot);
        shot.once(GameObjects.Events.DESTROY, () => this.shots.delete(shot));
    }

    cleanup(): void {
        if (this.cleaned) return;
        this.cleaned = true;
        this.fireTimer?.remove();
        this.lifespanTimer?.remove();
        this.scene.events.off(Scenes.Events.SHUTDOWN, this.cleanup, this);
        this.owner.off(GameObjects.Events.DESTROY, this.destroy, this);
        // The UpdateList may have destroyed the group before scene cleanup.
        if (this.options.constructs.scene) this.options.constructs.remove(this);
        for (const shot of this.shots) shot.destroy();
        this.shots.clear();
        // No physics body or colliders: constructs occupy their placement point
        // without pushing enemies or the player.
    }
}
