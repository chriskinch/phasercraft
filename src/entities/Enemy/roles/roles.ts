import type { EnemyConfig } from "@/types/game";

// Enemy roles (#1174, combat epic #1167). Every species fights in one of four
// roles, set per species in config/enemies/*.json:
// - brute: walks in front, between the player and its supports; hard to push back.
// - skirmisher: flanks, darting in and out within its reach; spreads around.
// - ranged: keeps its distance, spreading out from other ranged enemies.
// - support: stays behind the nearest brute; flees for a moment when targeted.
// Taunt, roots, stuns, retreat (steal) and a melee enemy's flee kite still
// override all of this (Enemy.steer).

export type Role = "brute" | "skirmisher" | "ranged" | "support";

/**
 * What an enemy is doing now, as the Combat lab overlay shows it. "winding up"
 * is set by the telegraph framework (#1170) while a signature move winds up;
 * auto-attacks have no windup, so roles alone never set it.
 */
export type RoleState = "idle" | "chasing" | "holding" | "attacking" | "fleeing" | "winding up";

export const ROLES: readonly Role[] = ["brute", "skirmisher", "ranged", "support"];

/** Melee roles take a surround slot next to their target. */
export const isMeleeRole = (role: Role): boolean => role === "brute" || role === "skirmisher";

// A species' archetype picks its role when its config names none.
const ROLE_BY_TYPE: Record<EnemyConfig["type"], Role> = {
    Melee: "skirmisher",
    Ranged: "ranged",
    Healer: "support",
};

export function roleOf(config: Pick<EnemyConfig, "type"> & { role?: Role }): Role {
    return config.role ?? ROLE_BY_TYPE[config.type] ?? "skirmisher";
}

/**
 * A miniboss always fights in melee (promoteToMiniboss makes it Melee with a
 * melee range), so a ranged or support species' miniboss fights as a brute.
 */
export const minibossRole = (role: Role): Role => (isMeleeRole(role) ? role : "brute");

// Surround: at most this many melee enemies hold a contact slot on one target.
export const CONTACT_SLOTS = 3;
// A contact slot sits this fraction of the enemy's reach from the target.
export const CONTACT_DEPTH = 0.75;
// Waiting melee enemies hold this far (px) beyond their reach.
export const WAIT_GAP = 50;
// A melee enemy more than this far (degrees) round from its slot walks around
// the target at WAIT_GAP instead of cutting through it.
export const FLANK_STEP_DEG = 60;
// Skirmishers dart in and out between these fractions of their reach.
export const DART_RANGE = [0.55, 0.95] as const;
export const DART_PERIOD_MS = 1400;

// Brutes take this share of the player's knockback.
export const BRUTE_KNOCKBACK = 0.5;

// Ranged enemies hold at this fraction of their range (the old kite spacing).
export const RANGED_KEEP = 0.85;
// Ranged enemies closer together than this (degrees round their target) spread apart.
export const RANGED_SPREAD_DEG = 45;
// A settled ranged enemy that the player walks up on stands and shoots this
// long before it backs off again, so the player can catch it for a hit.
export const RANGED_RETREAT_DELAY_MS = 700;
// How far inside its keep distance the player must come before it counts as closing in.
export const RANGED_CLOSE_SLACK = 12;

// A support looks for a brute within this many px of itself, and stands this
// far behind it from the target.
export const SUPPORT_BRUTE_RANGE = 300;
export const SUPPORT_BEHIND = 70;
// Targeted by the player, a support runs this much further away for
// SUPPORT_FLEE_MS, then won't flee again for SUPPORT_FLEE_COOLDOWN_MS.
export const SUPPORT_FLEE_DISTANCE = 150;
export const SUPPORT_FLEE_MS = 2000;
export const SUPPORT_FLEE_COOLDOWN_MS = 8000;
// A fleeing support's speed ramps this many times faster (its top speed is unchanged).
export const FLEE_BURST_BIAS = 4;
