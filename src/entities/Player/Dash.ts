import type { Scene } from "phaser";
import { dashTuning, type DashTuning } from "@config/dash";
import type { GameSceneLike } from "@/types/scene";
import type { Rect } from "@helpers/walkability";

// The player's dash (#1168): a short burst toward a point that dodges
// telegraphed enemy moves during its dodge window. Stopped by terrain (the
// scene's NavigationMap), never by enemies. Cancels whatever the player is
// doing, casts and channels alike (C7).

export interface Point {
    x: number;
    y: number;
}

/** What a dash needs from the player. Player implements it. */
export interface DashOwner {
    x: number;
    y: number;
    alive: boolean;
    dashing: boolean;
    body: Phaser.Physics.Arcade.Body;
    setPosition(x: number, y: number): unknown;
    isHeld(): boolean;
    /** Ends what the player is doing: queued approaches, casts, channels, walks. */
    cancelForDash(): void;
    /** Faces and animates toward `point` for the burst. */
    faceDash(point: Point): void;
    /** Hands movement back once the dash ends. */
    endDash(): void;
}

/**
 * How a class dashes. Every class uses the default now; a class version
 * (a Warrior's knockback, a Mage's blink) is a new entry in `CLASS_DASHES`,
 * not a rewrite (C8).
 */
export interface DashBehaviour {
    /** Moves `owner` from `from` toward `to` over `tuning.duration`; calls `done` once. */
    travel(dash: PlayerDash, from: Point, to: Point, tuning: DashTuning, done: () => void): void;
}

const CLASS_DASHES: Partial<Record<string, DashBehaviour>> = {};

export function dashBehaviourFor(classification: string): DashBehaviour {
    return CLASS_DASHES[classification] ?? burstDash;
}

/** Point `length` px from `from` toward `to` (at `from` when they coincide). */
export function pointToward(from: Point, to: Point, length: number): Point {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const d = Math.hypot(dx, dy);
    if (d === 0) return { ...from };
    return { x: from.x + (dx / d) * length, y: from.y + (dy / d) * length };
}

/**
 * The default dash: a straight burst, swept against terrain every frame.
 * Progress runs on the frame loop's raw clock rather than a tween, so slow
 * frames (a busy phone) still land the dash on time instead of stretching it.
 */
export const burstDash: DashBehaviour = {
    travel(dash, from, to, tuning, done) {
        const scene = dash.scene;
        const started = dash.frameNow();
        const ms = Math.max(1, tuning.duration * 1000);
        const tick = () => {
            const t = Math.min(1, (dash.frameNow() - started) / ms);
            const next = { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t };
            if (!dash.stepTo(next) || t >= 1) done();
        };
        scene.events.on("update", tick);
        dash.stopTravel = () => scene.events.off("update", tick);
    },
};

export class PlayerDash {
    // Stops the travel in progress (set by the behaviour); undefined when idle.
    public stopTravel?: () => void;
    // Scene-clock ms: when the current dash started, and when the next is allowed.
    private startedAt = -Infinity;
    private readyAt = 0;
    private dodgeUntil = -Infinity;
    private active = false;

    constructor(
        public scene: Scene,
        private owner: DashOwner,
        private behaviour: DashBehaviour = burstDash,
        private onChange?: (readyAtMs: number, cooldownMs: number) => void
    ) {}

    private now(): number {
        return this.scene.time.now;
    }

    /** The frame loop's raw clock (ms), for movement that must keep real time. */
    frameNow(): number {
        return this.scene.game?.loop?.now ?? this.scene.time.now;
    }

    isDashing(): boolean {
        return this.active;
    }

    /** True while telegraphed hits miss (from the dash's start, for the dodge window). */
    isDodging(): boolean {
        return this.now() < this.dodgeUntil;
    }

    /** Seconds until the dash is ready; 0 when it is. */
    cooldownRemaining(): number {
        return Math.max(0, (this.readyAt - this.now()) / 1000);
    }

    canDash(): boolean {
        return (
            this.owner.alive &&
            !this.owner.isHeld() &&
            !this.active &&
            // Another dash (Charge) owns the player's position.
            !this.owner.dashing &&
            this.cooldownRemaining() === 0
        );
    }

    /** Dashes toward `target` (world point). Returns false when it can't. */
    dashToward(target: Point): boolean {
        if (!this.canDash()) return false;
        const from = { x: this.owner.x, y: this.owner.y };
        if (from.x === target.x && from.y === target.y) return false;
        const tuning = dashTuning();
        this.owner.cancelForDash();
        const to = pointToward(from, target, tuning.distance);
        const now = this.now();
        this.startedAt = now;
        this.dodgeUntil = now + tuning.dodgeWindow * 1000;
        this.readyAt = now + tuning.cooldown * 1000;
        this.active = true;
        this.owner.dashing = true;
        this.owner.body.setVelocity(0);
        this.owner.faceDash(to);
        this.onChange?.(this.readyAt, tuning.cooldown * 1000);
        this.behaviour.travel(this, from, to, tuning, () => this.finish());
        return true;
    }

    /**
     * Moves the owner toward `next`, stopping short of terrain. Returns false
     * when terrain stopped it (the dash should end).
     */
    stepTo(next: Point): boolean {
        const owner = this.owner;
        const navigation = (this.scene as GameSceneLike).navigation;
        const from = { x: owner.x, y: owner.y };
        const hit = navigation ? navigation.firstHit(from, next, this.terrainBody()) : 1;
        const span = Math.hypot(next.x - from.x, next.y - from.y) || 1;
        const fraction = hit < 1 ? Math.max(0, hit - 0.001 / span) : 1;
        owner.setPosition(
            from.x + (next.x - from.x) * fraction,
            from.y + (next.y - from.y) * fraction
        );
        // Sync the body to the move, and its previous positions too: Arcade's
        // post-update adds (position - prevFrame) to the game object, which
        // would otherwise replay this move a second time next frame.
        const body = owner.body;
        body.updateFromGameObject();
        body.prev?.copy?.(body.position);
        body.prevFrame?.copy?.(body.position);
        return hit === 1;
    }

    private terrainBody(): Rect {
        const body = this.owner.body;
        body.updateFromGameObject();
        return {
            x: body.x - this.owner.x,
            y: body.y - this.owner.y,
            width: body.width,
            height: body.height,
        };
    }

    /** Ends a dash in progress (idempotent). Its cooldown keeps running. */
    finish(): void {
        this.stopTravel?.();
        this.stopTravel = undefined;
        if (!this.active) return;
        this.active = false;
        this.owner.body?.updateFromGameObject();
        this.owner.dashing = false;
        this.owner.endDash();
    }

    /** Seconds since the current or last dash started. */
    sinceStart(): number {
        return (this.now() - this.startedAt) / 1000;
    }

    cleanup(): void {
        this.stopTravel?.();
        this.stopTravel = undefined;
        this.active = false;
    }
}
