import type { PlayerStats } from "@/types/game";

// Flat stats gained per level past 1 (maintainer, 2026-12-07): the same for
// every class, so each level is a smaller share of a growing total. Sized with
// the progression model (docs/progression.md) so that at Lv 50, in mostly epic
// gear, the forest clears comfortably and the tundra is safe ~30% of the way in.
export const LEVEL_STAT_GAINS = {
    attack_power: 1,
    magic_power: 1,
    health_max: 25,
    defence: 1,
} as const satisfies Partial<Record<keyof PlayerStats, number>>;

/**
 * `stats` (class base + gear) plus the gains of `level`. Applied when the final
 * stats are derived, never stored in `base_stats`, so saves are unchanged and a
 * level change re-derives. Keys `stats` lacks are left alone. Pure.
 */
export const withLevelStats = (stats: PlayerStats, level: number): PlayerStats => {
    const gained = Math.max(0, Math.trunc(level) - 1);
    if (!gained) return stats;
    const next: PlayerStats = { ...stats };
    for (const [key, gain] of Object.entries(LEVEL_STAT_GAINS) as [keyof PlayerStats, number][]) {
        const value = next[key];
        if (typeof value === "number") (next[key] as number) = value + gain * gained;
    }
    return next;
};
