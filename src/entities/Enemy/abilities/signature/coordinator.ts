// Readability cap for signature moves (#1170): at most MAX_TELEGRAPHS moves
// winding up at once per group; a further move waits until one ends. A move
// that lays several zones counts once. Until enemies carry a pack id (#1175)
// the group is the move's target, so one player never faces more than two
// telegraphs at once.

export const MAX_TELEGRAPHS = 2;

type Group = Set<object>;
const groups = new WeakMap<object, Map<unknown, Group>>();

function groupFor(scene: object, key: unknown): Group {
    let byKey = groups.get(scene);
    if (!byKey) {
        byKey = new Map();
        groups.set(scene, byKey);
    }
    let group = byKey.get(key);
    if (!group) {
        group = new Set();
        byKey.set(key, group);
    }
    return group;
}

/** Claims a telegraph slot for `move` in `scene`'s group `key`; false when full. */
export function claimTelegraph(scene: object, key: unknown, move: object): boolean {
    const group = groupFor(scene, key);
    if (group.has(move)) return true;
    if (group.size >= MAX_TELEGRAPHS) return false;
    group.add(move);
    return true;
}

/** Frees `move`'s slot, wherever it is held. Idempotent. */
export function releaseTelegraph(scene: object, move: object): void {
    const byKey = groups.get(scene);
    if (!byKey) return;
    for (const [key, group] of byKey) {
        group.delete(move);
        if (group.size === 0) byKey.delete(key);
    }
}
