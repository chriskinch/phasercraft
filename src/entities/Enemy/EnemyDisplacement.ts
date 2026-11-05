import type { Physics, Tweens } from "phaser";
import type { Point } from "@helpers/spawnGeometry";

interface DisplacementTarget extends Point {
    alive: boolean;
    body?: Physics.Arcade.Body | null;
    setPosition(x: number, y: number): unknown;
}

/** Owns one pull, suspending Arcade simulation until its position is synchronized. */
export default class EnemyDisplacement {
    private tween?: Tweens.Tween;
    private body?: Physics.Arcade.Body;
    private enabled?: boolean;

    constructor(private readonly target: DisplacementTarget) {}

    get active(): boolean {
        return this.tween !== undefined;
    }

    pull(manager: Tweens.TweenManager, destination: Point, duration = 400): void {
        const target = this.target;
        if (
            !target.alive ||
            !target.body ||
            !Number.isFinite(destination.x) ||
            !Number.isFinite(destination.y) ||
            !Number.isFinite(duration) ||
            duration <= 0
        )
            return;

        this.stop();
        const body = target.body;
        this.body = body;
        this.enabled = body.enable;
        body.stop();
        body.enable = false;
        const start = { x: target.x, y: target.y };
        // Copy the destination: callers may reuse a live targeting vector.
        const end = { x: destination.x, y: destination.y };
        this.tween = manager.addCounter({
            from: 0,
            to: 1,
            duration,
            onUpdate: (tween: Tweens.Tween) => {
                if (this.tween !== tween) return;
                if (!target.alive || target.body !== body) {
                    this.stop(false);
                    return;
                }
                const progress = tween.getValue() ?? 0;
                target.setPosition(
                    start.x + (end.x - start.x) * progress,
                    start.y + (end.y - start.y) * progress
                );
                body.reset(target.x, target.y);
            },
            onComplete: (tween: Tweens.Tween) => {
                if (this.tween === tween) this.stop();
            },
        });
    }

    /** Death/teardown cancels without re-enabling a body being removed. */
    stop(resume = true): void {
        const tween = this.tween;
        this.tween = undefined;
        tween?.remove();
        if (this.body && this.target.body === this.body) {
            this.body.reset(this.target.x, this.target.y);
            if (resume && this.target.alive) this.body.enable = this.enabled ?? false;
        }
        this.body = undefined;
        this.enabled = undefined;
    }
}
