import type { Time } from "phaser";

type Clock = Pick<Time.Clock, "addEvent">;

/** One stacking damage-reduction grant (whole percent per stack). */
export interface DamageReductionStack {
    pctPerStack: number;
    durationMs: number;
    maxStacks: number;
}

interface Entry {
    stacks: number;
    pctPerStack: number;
    expiry: Time.TimerEvent;
}

/**
 * Short stacking damage-reduction buffs on the player (e.g. the Devotion
 * passive), added to the S4 combat-extras DR in Player.hit(). One entry per
 * source: each grant adds a stack (capped at `maxStacks`) and restarts that
 * source's shared timer; on expiry every stack of it drops. Timers live on the
 * scene clock (pause-aware); cleanup() releases them. Idempotent.
 */
class DamageReductionStacks {
    private readonly active = new Map<string, Entry>();

    constructor(private readonly clock: Clock) {}

    grant(source: string, { pctPerStack, durationMs, maxStacks }: DamageReductionStack): void {
        if (!(durationMs > 0) || !(maxStacks > 0)) return;
        const previous = this.active.get(source);
        previous?.expiry.remove();
        const expiry = this.clock.addEvent({
            delay: durationMs,
            callback: () => {
                if (this.active.get(source)?.expiry === expiry) this.active.delete(source);
            },
        });
        const stacks = Math.min(maxStacks, (previous?.stacks ?? 0) + 1);
        this.active.set(source, { stacks, pctPerStack, expiry });
    }

    /** The live stack count of `source` (0 when none). */
    stacks(source: string): number {
        return this.active.get(source)?.stacks ?? 0;
    }

    /** Whole percent of incoming damage removed by every live stack. */
    total(): number {
        let total = 0;
        for (const { stacks, pctPerStack } of this.active.values()) total += stacks * pctPerStack;
        return total;
    }

    cleanup(): void {
        for (const { expiry } of this.active.values()) expiry.remove();
        this.active.clear();
    }
}

export default DamageReductionStacks;
