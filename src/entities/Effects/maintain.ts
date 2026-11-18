import type { Time } from "phaser";
import { EFFECT_PULSE_MS } from "./effectDefs";

/**
 * Runs `pulse` every EFFECT_PULSE_MS on the scene clock. A maintained effect
 * (aura, condition) re-applies from its pulse with MAINTAINED_DURATION_MS, so
 * it lapses on its own once the pulse stops applying it: source dead, target
 * out of range or condition false. Returns an idempotent release.
 */
export function maintain(clock: Pick<Time.Clock, "addEvent">, pulse: () => void): () => void {
    const timer = clock.addEvent({ delay: EFFECT_PULSE_MS, callback: pulse, loop: true });
    let released = false;
    return () => {
        if (released) return;
        released = true;
        timer.remove();
    };
}
