// Ascension trial boss (docs/specs/ascension.md, step 6): one boss shared by
// every path. "Large HP pool, modest damage", one ability — a big spell nuke
// that charges slowly and is clearly telegraphed. All balance numbers live
// here, for review.
//
// Reference points (level-50 content): base-class players have 800–1300 HP and
// 15–60 defence before gear; a mid-distance miniboss (difficulty ~3) has
// ~3,600 HP and hits for ~360–1,000.
export const TRIAL_BOSS = {
    // Spritesheet baked from 49_Oni_C (scripts/build-player-sheets.ts), drawn 2×.
    texture: "ascension-boss",
    scale: 2,
    // Stat multiplier, applied like distance difficulty (applyDifficulty):
    // health and damage × difficulty. 10 shows as "Lv 47" on the health bar
    // (difficultyLevel: 10 × 5 × its species threat factor, ~0.93).
    difficulty: 10,
    // Base stats before `difficulty`: 8,000 HP, 40 per hit.
    health_max: 800,
    damage: 4,
    // Seconds between auto-attacks: 20 raw DPS, before defence.
    attack_speed: 2,
    // px/s; the player walks at 100, so the nuke can always be outrun.
    speed: 45,
    range: 60,
    // The whole arena: it always comes for the player.
    aggro_radius: 2000,
    health_regen_rate: 0,
    nuke: {
        // A full charge, from empty to blast; the bar and ring fill over it.
        charge_ms: 12000,
        // The ring flashes for this long before the blast.
        warning_ms: 3000,
        // Blast radius around the boss, in world px.
        radius: 180,
        // × the boss's (difficulty-scaled) damage: 15 × 40 = 600 raw.
        damage: 15,
    },
} as const;

export interface TrialNukeConfig {
    charge_ms: number;
    warning_ms: number;
    radius: number;
    damage: number;
}

// --- Pure nuke logic -----------------------------------------------------------

/** Raw nuke damage before the player's defence: `nuke.damage` × boss damage. */
export const nukePower = (bossDamage: number, nuke: TrialNukeConfig = TRIAL_BOSS.nuke): number =>
    Math.round(bossDamage * nuke.damage);

/** Whether a point is inside the blast. */
export const inNukeRadius = (
    boss: { x: number; y: number },
    target: { x: number; y: number },
    radius: number = TRIAL_BOSS.nuke.radius
): boolean => Math.hypot(target.x - boss.x, target.y - boss.y) <= radius;

export interface NukeTelegraph {
    // 0 → 1 over the charge.
    progress: number;
    // Inner fill radius in world px, growing to the blast radius.
    fillRadius: number;
    // In the last `warning_ms`: the ring flashes and the bar turns red.
    warning: boolean;
}

/**
 * What the charge telegraph shows `elapsedMs` into a charge. Clamped, so a
 * late frame never overshoots the ring.
 */
export const nukeTelegraph = (
    elapsedMs: number,
    nuke: TrialNukeConfig = TRIAL_BOSS.nuke
): NukeTelegraph => {
    const progress = Math.min(1, Math.max(0, elapsedMs / nuke.charge_ms));
    return {
        progress,
        fillRadius: nuke.radius * progress,
        warning: elapsedMs >= nuke.charge_ms - nuke.warning_ms,
    };
};
