import { SPELL_VALUES } from "@/lib/spellValues";
import { GameObjects, Physics, Scene, Scenes, Time, type Events } from "phaser";
import type Enemy from "@entities/Enemy/Enemy";
import type Player from "@entities/Player/Player";
import type { ArcadeCollisionObject } from "@/types/game";
import type { GameSceneLike } from "@/types/scene";

// The objects this area effect overlaps with: the player and active enemies.
// Both carry a custom `uuid`; `name` is the Phaser GameObject name.
type OverlapTarget = Player | Enemy;

// Which bodies the effect overlaps: active enemies plus the player ("all", the
// Consecration default), or active enemies only.
export type AreaEffectTargets = "all" | "enemies";

export interface AreaEffectOptions {
    // Sprite texture key. Default "consecration".
    texture?: string;
    // Default "all".
    targets?: AreaEffectTargets;
    // Seconds between overlap events per target. Default Consecration's interval.
    interval?: number;
    // Scales the sprite and its body together (Sanctified Ground). Default 1.
    visualScale?: number;
}

class AreaEffect extends GameObjects.Sprite {
    public body!: Physics.Arcade.Body;
    public timestamps?: Record<string, number>;
    public lifespanTimer?: Time.TimerEvent;
    public enemyCollider?: Physics.Arcade.Collider;
    public playerCollider?: Physics.Arcade.Collider;
    public interval: number;
    // Held so cleanup() can unsubscribe after destroy() has cleared `this.scene`.
    private sceneEvents?: Events.EventEmitter;

    constructor(
        scene: Scene,
        x: number,
        y: number,
        lifespan: number,
        range: number,
        options: AreaEffectOptions = {}
    ) {
        const {
            texture = "consecration",
            targets = "all",
            interval = SPELL_VALUES.Consecration.interval,
            visualScale = 1,
        } = options;
        super(scene, x, y - 7, texture);
        this.interval = interval;
        scene.physics.world.enable(this);
        scene.add.existing(this);

        this.addOverlaps(targets);

        this.body.isCircle = true;

        // Arcade takes the circle's radius and offset in source pixels and
        // multiplies both by the sprite's scale, so pass the unscaled radius:
        // the effective radius is `range` and the body stays centred.
        const radius = range / visualScale;
        const offset = this.width / 2 - radius;
        this.body.setCircle(radius, offset, offset);

        this.setScale(visualScale, 0.8 * visualScale);

        this.timestamps = {};

        this.lifespanTimer = this.scene.time.delayedCall(
            lifespan * 1000,
            () => {
                delete this.timestamps;
                this.destroy();
            },
            [],
            this
        );

        // Lifecycle: the lifespan timer and overlap colliders outlive a plain
        // destroy. Release them when the effect is destroyed so stale colliders
        // don't accumulate over repeated casts within a run, and on scene
        // SHUTDOWN, which does not destroy GameObjects.
        this.once(GameObjects.Events.DESTROY, this.cleanup, this);
        this.sceneEvents = scene.events;
        scene.events.once(Scenes.Events.SHUTDOWN, this.cleanup, this);
    }

    // Registers the overlap colliders. The player collider exists only for
    // `targets: "all"`, so an enemy-only effect never reports the player.
    addOverlaps(targets: AreaEffectTargets): void {
        const scene = this.scene as GameSceneLike;
        this.enemyCollider = this.scene.physics.add.overlap(
            scene.active_enemies,
            this,
            this.overlap,
            this.throttle,
            this
        );
        if (targets === "all") {
            this.playerCollider = this.scene.physics.add.overlap(
                scene.player,
                this,
                this.overlap,
                this.throttle,
                this
            );
        }
    }

    // Arcade overlap callback. The bodies registered above are the player and
    // active enemies, so the colliding object is a Player or Enemy.
    overlap(object: ArcadeCollisionObject): void {
        const target = object as OverlapTarget;
        const type = target.name === "player" ? "player" : "enemy";
        // Non-null assertion preserves the JS behavior: timestamps is only
        // deleted immediately before destroy(), after which overlap() (a
        // collider callback) is no longer invoked.
        this.timestamps![target.uuid] = this.scene.game.getTime();
        this.emit(`${type}:area:overlap`, target);
    }

    // Arcade overlap process-callback. Same Player|Enemy target as overlap().
    throttle(object: ArcadeCollisionObject): boolean {
        const target = object as OverlapTarget;
        const last = this.timestamps![target.uuid];
        return last ? this.scene.game.getTime() - last > this.interval * 1000 : !last;
    }

    // Idempotent. Collider.destroy() removes it from the world, so each
    // collider is released once and the reference cleared; removal from an
    // already shut-down world is a safe no-op.
    cleanup(): void {
        this.sceneEvents?.off(Scenes.Events.SHUTDOWN, this.cleanup, this);
        this.sceneEvents = undefined;
        this.lifespanTimer?.remove();
        this.lifespanTimer = undefined;
        this.enemyCollider?.destroy();
        this.enemyCollider = undefined;
        this.playerCollider?.destroy();
        this.playerCollider = undefined;
    }
}

export default AreaEffect;
