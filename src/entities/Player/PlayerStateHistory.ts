import type { Scene, Time } from "phaser";

export interface PlayerStateSample {
    health: number;
    x: number;
    y: number;
}

// Retain six seconds plus the newest sample, covering the L3 health restore.
const INTERVAL_MS = 100;
const CAPACITY = 61;

/** Fixed storage and O(1) sampling; time advances only with the scene timer. */
export default class PlayerStateHistory {
    private samples: PlayerStateSample[] = [];
    private next = 0;
    private timer?: Time.TimerEvent;
    private events: Scene["events"];
    private stopped = false;

    constructor(scene: Scene, read: () => PlayerStateSample) {
        this.events = scene.events;
        const record = () => {
            if (this.stopped) return;
            this.samples[this.next] = { ...read() };
            this.next = (this.next + 1) % CAPACITY;
        };
        record();
        this.timer = scene.time.addEvent({ delay: INTERVAL_MS, loop: true, callback: record });
        this.events.once("shutdown", this.cleanup, this);
    }

    /** Nearest retained sample at or before the requested age; clamps to available history. */
    sampleAt(msAgo: number): PlayerStateSample | undefined {
        if (!Number.isFinite(msAgo) || !this.samples.length) return undefined;
        const age = Math.min(this.samples.length - 1, Math.ceil(Math.max(0, msAgo) / INTERVAL_MS));
        const index = (this.next - 1 - age + this.samples.length) % this.samples.length;
        // index is reduced modulo samples.length, which is non-zero here.
        return { ...this.samples[index]! };
    }

    cleanup(): void {
        if (this.stopped) return;
        this.stopped = true;
        this.timer?.remove();
        this.timer = undefined;
        this.events.off("shutdown", this.cleanup, this);
        this.samples = [];
        this.next = 0;
    }
}
