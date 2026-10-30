import type { Time } from "phaser";
import { applyCC } from "./applyCC";

/** The clock a root's expiry runs on (scene.time: pause-aware). */
export type RootClock = Pick<Time.Clock, "delayedCall">;

/** What a root needs from an enemy: its body, sprite and CC resistance. */
export interface RootTarget {
    // Unset on test fakes; only an explicit `false` (dead) counts.
    alive?: boolean;
    readonly cc_duration_mult: number;
    // Cleared by destroy(), so a despawned enemy may have none.
    body?: {
        setMaxVelocity(x: number, y?: number): unknown;
        checkCollision: { none: boolean };
    } | null;
    monster: { anims: { pause(): unknown; resume(): unknown } };
    roots?: EnemyRoots;
}

// Max velocity an unrooted enemy goes back to (its movement caps speed itself).
const FREE_VELOCITY = 10000;

/**
 * Independently owned roots on one enemy (#698). Each source (a spell) holds
 * its own expiry timer; the enemy stays rooted until the last one ends, so one
 * source ending never frees an enemy another still holds. Re-rooting from the
 * same source refreshes only that source's timer. Durations go through
 * applyCC (boss resistance, #108). Created on first root (rootEnemy).
 */
class EnemyRoots {
    // One entry per source; identity tells a live entry from a refreshed one.
    private owners = new Map<object, { timer?: Time.TimerEvent }>();

    constructor(private readonly target: RootTarget) {}

    has(): boolean {
        return this.owners.size > 0;
    }

    add(source: object, clock: RootClock, baseDuration: number): void {
        this.owners.get(source)?.timer?.remove();
        const entry: { timer?: Time.TimerEvent } = {};
        this.owners.set(source, entry);
        entry.timer = clock.delayedCall(applyCC(this.target, baseDuration) * 1000, () => {
            // A refresh replaced this entry: the newer one owns the release.
            if (this.owners.get(source) === entry) this.release(source);
        });

        const { body, monster } = this.target;
        body?.setMaxVelocity(0, 0);
        monster.anims.pause();
        if (body) body.checkCollision.none = true;
    }

    /** Ends `source`'s root; frees the enemy once no root is left. Idempotent. */
    release(source: object): void {
        const entry = this.owners.get(source);
        if (!entry) return;
        entry.timer?.remove();
        this.owners.delete(source);
        if (this.owners.size) return;

        const { body, monster, alive } = this.target;
        // Dead (death() already cleared us) or despawned (no body): nothing to free.
        if (!body || alive === false) return;
        body.setMaxVelocity(FREE_VELOCITY, FREE_VELOCITY);
        monster.anims.resume();
        body.checkCollision.none = false;
    }

    /** Consumes roots on a live enemy, restoring movement and animation. */
    releaseAll(): void {
        for (const source of [...this.owners.keys()]) this.release(source);
    }

    /**
     * Drops every root and its timer without touching the body: for death,
     * DESTROY and scene SHUTDOWN, where the enemy is not freed. Idempotent.
     */
    clear(): void {
        this.owners.forEach(({ timer }) => timer?.remove());
        this.owners.clear();
    }
}

/** Roots `target` for `source`, for `baseDuration` seconds before resistance. */
export function rootEnemy(
    target: RootTarget,
    source: object,
    clock: RootClock,
    baseDuration: number
): void {
    if (target.alive === false) return;
    target.roots ??= new EnemyRoots(target);
    target.roots.add(source, clock, baseDuration);
}

/** Ends `source`'s root on `target` early. Safe after expiry, death or cleanup. */
export function releaseRoot(target: RootTarget, source: object): void {
    target.roots?.release(source);
}

export default EnemyRoots;
