import type { GameObjects, Physics, Scene } from "phaser";
import type { Point } from "@helpers/spawnGeometry";
import type { GameSceneLike } from "@/types/scene";

interface Mover extends GameObjects.GameObject, Point {
    scene: Scene;
    body: Physics.Arcade.Body;
}

/** Owns one remaining route; repeated chase requests reuse it, even at rest. */
export default class MovementPath {
    public points: Point[] = [];
    private goal?: Point;
    private stoppedAt?: Point;
    private graphics?: GameObjects.Graphics;
    private lastPosition?: Point;
    private stalledMs = 0;
    private bodyOffset?: Point;
    private allowDrag?: boolean;

    constructor(private entity: Mover) {}

    get target(): Point | undefined {
        return this.points[0];
    }

    request(goal: Point, replanDistance = 0): void {
        const entity = this.entity;
        const current = this.position();
        if (
            this.goal &&
            Math.hypot(this.goal.x - goal.x, this.goal.y - goal.y) <= replanDistance &&
            (!this.stoppedAt ||
                Math.hypot(current.x - this.stoppedAt.x, current.y - this.stoppedAt.y) < 2)
        )
            return;
        this.goal = { ...goal };
        this.stoppedAt = undefined;
        this.lastPosition = undefined;
        this.stalledMs = 0;
        const navigation = (entity.scene as GameSceneLike).navigation;
        if (navigation) {
            const body = entity.body;
            if (!this.bodyOffset) {
                body.updateFromGameObject();
                this.bodyOffset = { x: body.x - entity.x, y: body.y - entity.y };
            }
            this.points = navigation.findPath(this.position(), goal, {
                x: this.bodyOffset.x,
                y: this.bodyOffset.y,
                width: body.width,
                height: body.height,
            });
        } else {
            this.points = [{ ...goal }];
        }
    }

    /** Returns false when the route has finished or movement is obstructed. */
    follow(speed: number, delta = 0): boolean {
        const entity = this.entity;
        // Arcade steps before Scene.update and syncs the container afterwards.
        // Steer from the body's current position, not last frame's container.
        const current = this.position();
        while (
            this.target &&
            Math.hypot(this.target.x - current.x, this.target.y - current.y) < 0.1
        )
            this.points.shift();
        if (!this.target) {
            this.finish();
            return false;
        }
        if (
            this.lastPosition &&
            speed > 0 &&
            Math.hypot(current.x - this.lastPosition.x, current.y - this.lastPosition.y) < 0.01
        )
            this.stalledMs += delta;
        else this.stalledMs = 0;
        this.lastPosition = current;
        // Characters can temporarily obstruct one another. End a blocked move
        // rather than running forever; a changed target can request a new route.
        if (this.stalledMs >= 500) {
            this.finish();
            return false;
        }
        const distance = Math.hypot(this.target.x - current.x, this.target.y - current.y);
        const world = entity.scene.physics.world;
        const stepMs = world?.fixedStep ? 1000 / world.fps : 0;
        const movementMs = Math.max(delta || 1000 / 60, stepMs);
        // This follower steers velocity itself. Arcade's idle drag would
        // otherwise cancel the enemies' acceleration ramp before each step.
        this.allowDrag ??= entity.body.allowDrag;
        entity.body.allowDrag = false;
        entity.scene.physics.moveTo(
            entity,
            this.target.x + entity.x - current.x,
            this.target.y + entity.y - current.y,
            Math.min(speed, distance / (movementMs / 1000))
        );
        this.draw();
        return true;
    }

    private finish(): void {
        this.points = [];
        this.stoppedAt = this.position();
        if (this.entity.body && this.allowDrag !== undefined)
            this.entity.body.allowDrag = this.allowDrag;
        this.graphics?.clear();
    }

    cancel(): void {
        this.finish();
        this.goal = undefined;
    }

    private position(): Point {
        const body = this.entity.body;
        return this.bodyOffset && body?.position
            ? { x: body.position.x - this.bodyOffset.x, y: body.position.y - this.bodyOffset.y }
            : { x: this.entity.x, y: this.entity.y };
    }

    private draw(): void {
        const scene = this.entity.scene;
        if (!scene.sys?.game.config.physics.arcade?.debug) return;
        this.graphics ??= scene.add.graphics().setDepth(10000);
        this.graphics.clear().lineStyle(1 / scene.cameras.main.zoom, 0x00ffff);
        const current = this.position();
        this.graphics.beginPath().moveTo(current.x, current.y);
        for (const point of this.points) this.graphics.lineTo(point.x, point.y);
        this.graphics.strokePath();
    }

    cleanup(): void {
        this.cancel();
        this.graphics?.destroy();
        this.graphics = undefined;
    }
}
