import type Enemy from "./Enemy";

/**
 * Roots `target` for `source`, for `baseDuration` seconds before resistance
 * (#698): a `root` effect (#639), one per source, so the enemy stays rooted
 * until the last source ends. Re-rooting from a source refreshes only its own.
 */
export function rootEnemy(target: Enemy, source: object, baseDuration: number): void {
    if (target.alive === false) return;
    const held = target.isRooted();
    // The first root locks through the effects' change; a later one re-locks,
    // since a stun's thaw may have resumed the animation.
    target.effects?.apply({ id: "root", source, durationMs: baseDuration * 1000 });
    if (held) target.syncRootPhysics(true);
}

/** Ends `source`'s root on `target` early. Safe after expiry, death or cleanup. */
export function releaseRoot(target: Enemy, source: object): void {
    target.effects?.remove({ id: "root", source });
}
