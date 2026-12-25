import { CONTACT_SLOTS } from "./roles";

// Surround (#1174): melee enemies take separate slots around their target, at
// most CONTACT_SLOTS at once, spaced evenly round it. The first enemy to claim
// sets where the ring starts; the rest take the free slot nearest their own
// side. An enemy keeps its slot only while it claims it every frame, so a dead,
// stunned, taunted-away or leashed enemy frees it within STALE_MS.

export const STALE_MS = 400;

const TAU = Math.PI * 2;
const SPACING = TAU / CONTACT_SLOTS;

/** Smallest signed angle (radians) from `a` to `b`. */
export function angleDiff(a: number, b: number): number {
    let d = (b - a) % TAU;
    if (d > Math.PI) d -= TAU;
    if (d < -Math.PI) d += TAU;
    return d;
}

interface Holder {
    slot: number;
    seen: number;
}

export class SlotBook {
    private holders = new Map<object, Holder>();
    private base = 0;

    /**
     * The angle (radians, from the target) of `enemy`'s contact slot, or null
     * when every slot is taken and it must wait. `preferred` is the side it
     * would like to stand on.
     */
    claim(enemy: object, preferred: number, now: number): number | null {
        this.prune(now);
        const held = this.holders.get(enemy);
        if (held) {
            held.seen = now;
            return this.angle(held.slot);
        }
        if (this.holders.size >= CONTACT_SLOTS) return null;
        if (this.holders.size === 0) this.base = preferred;
        const taken = new Set([...this.holders.values()].map((h) => h.slot));
        let best = -1;
        let bestGap = Infinity;
        for (let slot = 0; slot < CONTACT_SLOTS; slot++) {
            if (taken.has(slot)) continue;
            const gap = Math.abs(angleDiff(preferred, this.angle(slot)));
            if (gap < bestGap) {
                best = slot;
                bestGap = gap;
            }
        }
        this.holders.set(enemy, { slot: best, seen: now });
        return this.angle(best);
    }

    release(enemy: object): void {
        this.holders.delete(enemy);
    }

    holds(enemy: object): boolean {
        return this.holders.has(enemy);
    }

    get size(): number {
        return this.holders.size;
    }

    private angle(slot: number): number {
        return this.base + slot * SPACING;
    }

    private prune(now: number): void {
        for (const [enemy, holder] of this.holders)
            if (now - holder.seen > STALE_MS) this.holders.delete(enemy);
    }
}

const books = new WeakMap<object, SlotBook>();

/** The slot book for melee enemies fighting `target` (the player or a minion). */
export function slotsFor(target: object): SlotBook {
    let book = books.get(target);
    if (!book) {
        book = new SlotBook();
        books.set(target, book);
    }
    return book;
}
