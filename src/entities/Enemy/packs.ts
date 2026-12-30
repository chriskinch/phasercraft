// Pack tactics (#1175, combat epic #1167): alert and leash. Spec values are
// starting points for Chris's playtest. Phaser-free, so the spawner can use it.

/** Packmates this close to the one that saw or was hit join in. */
export const PACK_ALERT_RADIUS = 300;
/** Any enemy this close to a hit joins in, whatever its pack. */
export const HIT_ALERT_RADIUS = 150;
/** How long after the alert each one joins, in ms (random in the range). */
export const ALERT_STAGGER_MS: readonly [number, number] = [200, 600];
/** Further than this from its spawn, an enemy gives up and walks back. */
export const LEASH_DISTANCE = 700;
/** This long without hitting or being hit, an enemy gives up, in ms. */
export const LEASH_IDLE_MS = 8000;
/**
 * An engaged enemy this close (px) to whoever it fights is still in the fight,
 * waiting on a surround slot or backing off, so the 8s clock waits too.
 */
export const LEASH_CLOSE = 150;
/** Within this of its spawn (its wander area and a step), a leashing enemy is home. */
export const HOME_RADIUS = 60;
/** Home, it heals and stands this long (ms), still untouchable, before it can be pulled again. */
export const LEASH_SETTLE_MS = 1000;

let next_pack = 0;

/** A fresh pack id, for one spawner cluster or POI anchor pack. */
export function newPackId(prefix = "pack"): string {
    next_pack += 1;
    return `${prefix}-${next_pack}`;
}

/** What an alert needs to know about an enemy. */
export interface PackAlertee {
    x: number;
    y: number;
    alive: boolean;
    pack: string | null;
    /** Fighting already, or walking home: an alert leaves it be. */
    isEngaged(): boolean;
    isLeashing(): boolean;
}

/**
 * Who an alert from `source` reaches: its live packmates within
 * PACK_ALERT_RADIUS and, for a hit, any enemy within HIT_ALERT_RADIUS. Skips
 * the source and anyone already fighting or walking home.
 */
export function alertReach<E extends PackAlertee>(
    source: E,
    others: Iterable<E>,
    hit: boolean
): E[] {
    const reached: E[] = [];
    for (const other of others) {
        if (other === source || !other.alive || other.isEngaged() || other.isLeashing()) continue;
        const distance = Math.hypot(source.x - other.x, source.y - other.y);
        const packmate = source.pack !== null && other.pack === source.pack;
        if ((packmate && distance <= PACK_ALERT_RADIUS) || (hit && distance <= HIT_ALERT_RADIUS))
            reached.push(other);
    }
    return reached;
}

/** One stagger delay, in ms. */
export function alertDelay(random: () => number = Math.random): number {
    const [min, max] = ALERT_STAGGER_MS;
    return min + random() * (max - min);
}

/** Whether an engaged enemy should give up the chase now. */
export function shouldLeash(
    distanceFromHome: number,
    sinceExchangeMs: number,
    leashes: boolean
): boolean {
    if (!leashes) return false;
    return distanceFromHome > LEASH_DISTANCE || sinceExchangeMs > LEASH_IDLE_MS;
}

// Break off (#1175): a hurt support or skirmisher backs off behind its pack.

/** Health share below which a support or skirmisher breaks off. */
export const BREAK_OFF_HEALTH = 0.25;
/** How long a break off lasts (ms). */
export const BREAK_OFF_MS = 3000;
/** A packmate fighting within this (px) is a pack to hide behind. */
export const BREAK_OFF_COVER_RADIUS = PACK_ALERT_RADIUS;
/** How far behind its cover (px, away from the target) it waits. */
export const BREAK_OFF_BEHIND = 90;
/** Ways it may back off, off straight back (radians), straightest first. */
export const BREAK_OFF_ANGLES: readonly number[] = [0, 0.52, -0.52, 1.05, -1.05];

/** Whether an enemy should break off now. Once per fight. */
export function shouldBreakOff(options: {
    role: string | null;
    share: number;
    alreadyBrokeOff: boolean;
    hasCover: boolean;
}): boolean {
    const { role, share, alreadyBrokeOff, hasCover } = options;
    if (alreadyBrokeOff || !hasCover) return false;
    if (role !== "support" && role !== "skirmisher") return false;
    return share > 0 && share < BREAK_OFF_HEALTH;
}
