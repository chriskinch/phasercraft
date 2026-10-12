/** Highest player level (Phase 16, ascension spec). XP past it is discarded. */
export const MAX_PLAYER_LEVEL = 100;

/** XP needed to go from `level` to `level + 1`. */
export const xpForLevel = (level: number): number => level * level + level * 10;

/** Total XP needed to reach `level` from level 1. */
export const xpToReachLevel = (level: number): number => {
    let total = 0;
    for (let l = 1; l < level; l++) total += xpForLevel(l);
    return total;
};

/** Total XP at the level cap; `state.game.xp` never exceeds it. */
export const MAX_PLAYER_XP = xpToReachLevel(MAX_PLAYER_LEVEL);

/** Clamp total XP to the level cap. */
export const clampXp = (xp: number): number => Math.min(xp, MAX_PLAYER_XP);
