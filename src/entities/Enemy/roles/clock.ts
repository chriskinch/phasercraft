// The clock role timing runs on (#1174): milliseconds of game time since the
// scene first planned a role, summed from frame deltas. Not the game loop's
// absolute time, which starts wherever the page's clock was, so a seeded,
// fixed-step replay plans the same from any start time (and float rounding
// near a timing edge can't differ between runs).
interface Clock {
    elapsed: number;
    frame: number;
}

const clocks = new WeakMap<object, Clock>();

/** Advances `scene`'s role clock once per frame (`frame` = the loop's time) and returns it. */
export function roleTime(scene: object, frame: number, delta: number): number {
    let clock = clocks.get(scene);
    if (!clock) {
        clock = { elapsed: 0, frame };
        clocks.set(scene, clock);
    } else if (clock.frame !== frame) {
        clock.frame = frame;
        clock.elapsed += delta;
    }
    return clock.elapsed;
}
