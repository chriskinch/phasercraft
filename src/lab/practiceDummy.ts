import type { GameObjects, Scene } from "phaser";

// The Combat lab's practice dummy (#1169): a training post that telegraphs a
// slam on a loop, for tuning the dash against a windup before any enemy has a
// signature move. A red zone fills over the windup; when it is full, a player
// inside the zone and outside the dash's dodge window takes a hit. Not an
// enemy: nothing targets it, it never moves and it is not in `enemies()`.

export interface DummyTarget {
    x: number;
    y: number;
    alive: boolean;
    dash: { isDodging(): boolean };
    health: {
        getValue(): number;
        stats: { max: number };
        adjustValue(adj: number, type?: string, crit?: boolean): unknown;
        tick?: { paused: boolean };
    };
}

export const DUMMY_DEFAULTS = Object.freeze({
    /** Seconds the zone takes to fill. Adjustable in the Combat lab. */
    windup: 1,
    /** Seconds between one slam landing and the next windup starting. */
    rest: 1.5,
    /** World px from the dummy's centre that the slam reaches. */
    radius: 70,
    /** Share of the player's max health one slam takes. */
    damage: 0.1,
});

let windupOverride = 0;

/** The windup in effect: the Combat lab's override (seconds), or the default. */
export function dummyWindup(): number {
    return windupOverride > 0 ? windupOverride : DUMMY_DEFAULTS.windup;
}

/** Sets the windup used from the next slam on; 0 returns to the default. */
export function setDummyWindup(seconds: number): void {
    windupOverride = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
}

/** Whether a slam from `dummy` lands on `target` now. */
export function slamLands(dummy: { x: number; y: number }, target: DummyTarget): boolean {
    if (!target.alive || target.dash.isDodging()) return false;
    return Math.hypot(target.x - dummy.x, target.y - dummy.y) <= DUMMY_DEFAULTS.radius;
}

/** A slam's damage: a share of max health, never the last point. */
export function slamDamage(target: DummyTarget): number {
    const hit = Math.max(1, Math.round(target.health.stats.max * DUMMY_DEFAULTS.damage));
    return Math.min(hit, Math.max(0, target.health.getValue() - 1));
}

const ZONE_COLOUR = 0xff3b3b;
const POST_COLOUR = 0x7a5230;
const STRAW_COLOUR = 0xd9b44a;

export class PracticeDummy {
    private readonly zone: GameObjects.Graphics;
    private readonly post: GameObjects.Graphics;
    // Scene-clock ms when the next slam lands.
    private landsAt: number;
    private released = false;
    // The zone filled this frame; the slam resolves on the next one.
    private landing = false;
    // performance.now() at the last frame, for nextSlam between frames.
    private frameAt = performance.now();
    // The player's health regen, paused while the dummy is out so the health
    // bar shows exactly which slams landed. Restored on release.
    private readonly regenWasPaused: boolean | undefined;

    constructor(
        private readonly scene: Scene,
        public readonly x: number,
        public readonly y: number,
        private readonly target: () => DummyTarget | undefined
    ) {
        this.zone = scene.add.graphics().setDepth(0.5);
        this.post = scene.add.graphics().setDepth(y);
        this.drawPost();
        this.landsAt = this.now() + (DUMMY_DEFAULTS.rest + dummyWindup()) * 1000;
        const tick = target()?.health.tick;
        this.regenWasPaused = tick?.paused;
        if (tick) tick.paused = true;
        // After the scene's own update, so a dash pressed this frame already counts.
        scene.events.on("postupdate", this.update, this);
    }

    private now(): number {
        return this.scene.time.now;
    }

    /**
     * Seconds until the next slam lands. Read between frames too, so it counts
     * the real time since the last frame: a reading straight after a slow frame
     * would otherwise run up to a frame late.
     */
    nextSlam(): number {
        const sinceFrame = Math.max(0, performance.now() - this.frameAt);
        return Math.max(0, (this.landsAt - this.now() - sinceFrame) / 1000);
    }

    update(): void {
        if (this.released) return;
        this.frameAt = performance.now();
        if (this.landing) {
            // The frame after the zone filled: input that reached the game by
            // then (a dash pressed just before the fill, on a slow frame) counts.
            this.landing = false;
            this.slam();
            this.landsAt = this.now() + (DUMMY_DEFAULTS.rest + dummyWindup()) * 1000;
        } else if (this.now() >= this.landsAt) {
            this.landing = true;
        }
        this.drawZone();
    }

    private slam(): void {
        const target = this.target();
        if (!target || !slamLands(this, target)) return;
        const damage = slamDamage(target);
        if (damage > 0) target.health.adjustValue(-damage, "physical", false);
    }

    // The zone shows only during the windup: an outline, filling from the centre.
    private drawZone(): void {
        const windupMs = dummyWindup() * 1000;
        const left = this.landsAt - this.now();
        this.zone.clear();
        if (left > windupMs) return;
        const progress = 1 - Math.max(0, left) / windupMs;
        const r = DUMMY_DEFAULTS.radius;
        this.zone.lineStyle(2, ZONE_COLOUR, 0.9).strokeCircle(this.x, this.y, r);
        this.zone.fillStyle(ZONE_COLOUR, 0.3).fillCircle(this.x, this.y, r * progress);
    }

    // A straw training post: a pole, a crossbar and a straw head.
    private drawPost(): void {
        const g = this.post;
        const { x, y } = this;
        g.fillStyle(0x000000, 0.25).fillEllipse(x, y + 1, 18, 6);
        g.fillStyle(POST_COLOUR, 1).fillRect(x - 2, y - 26, 4, 27);
        g.fillRect(x - 10, y - 18, 20, 3);
        g.fillStyle(STRAW_COLOUR, 1).fillCircle(x, y - 28, 5);
        g.fillRect(x - 5, y - 22, 10, 10);
    }

    /** Removes the dummy and hands the player's regen back. Idempotent. */
    release(): void {
        if (this.released) return;
        this.released = true;
        this.scene.events.off("postupdate", this.update, this);
        const tick = this.target()?.health.tick;
        if (tick && this.regenWasPaused !== undefined) tick.paused = this.regenWasPaused;
        this.zone.destroy();
        this.post.destroy();
    }
}
