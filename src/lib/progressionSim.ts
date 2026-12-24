// Progression model: how long each level takes and how far out a player can
// fight, from the game's real tuning numbers plus a few stated assumptions.
// A planning tool, not a combat simulator — it predicts the *shape* of the
// curve (where it flattens, where it walls) so tuning changes can be compared.
// Run it with `npm run sim:progression`; method and caveats in
// docs/progression.md. Everything marked ASSUMPTION is a knob in
// `DEFAULT_SIM_OPTIONS` to calibrate against real play.

import enemies from "@config/enemies";
import { GROUP_SIZE, PACK_SIZE, PACK_WEIGHT_AT_EDGE, SPAWN_CONFIG_WEIGHTS } from "@config/area";
import { killXp, LEVEL_BANDS, statMultiplierForLevel, xpFalloff } from "@helpers/levelBands";
import { LEVEL_STAT_GAINS } from "@/lib/levelStats";
import { speciesWeights } from "@helpers/speciesWeighting";
import { BIOMES, BIOME_IDS, type BiomeId } from "@/scenes/biomes/biomes";
import { CHARACTER_BASE_STATS } from "@/types/game";
import { MAX_PLAYER_LEVEL, xpForLevel } from "./playerLevel";

type EnemyRow = {
    tier: number;
    health_max: number;
    damage: number;
    attack_speed: number;
    coin_multiplier: number;
    loot_table: { name: string; rate: number }[];
};
const SPECIES = enemies as unknown as Record<string, EnemyRow>;

export type GearTier = "none" | "common" | "fine" | "rare" | "epic" | "legendary";
export const GEAR_TIERS: readonly GearTier[] = [
    "none",
    "common",
    "fine",
    "rare",
    "epic",
    "legendary",
];

// Armory pool bands and prices (api/armory/_lib/generateItem.ts): mid-band pool.
export const GEAR_POOL: Record<GearTier, number> = {
    none: 0,
    common: 22.5,
    fine: 37.5,
    rare: 60,
    epic: 97.5,
    legendary: 165,
};
const GEAR_COST: Record<GearTier, number> = {
    none: 0,
    common: 20,
    fine: 80,
    rare: 300,
    epic: 1200,
    legendary: 5000,
};
// Four equipment slots (EQUIPMENT_SLOTS).
const SLOTS = 4;

export type PlayerClass = keyof typeof CHARACTER_BASE_STATS;

export interface SimOptions {
    playerClass: PlayerClass;
    /** XP to go from `level` to `level + 1`. Defaults to the game's curve. */
    xpForLevel: (level: number) => number;
    /** Biome order, level bands (LEVEL_BANDS) and species (BIOMES). */
    biomes: { id: string; band: readonly [number, number]; species: string[] }[];
    /**
     * ASSUMPTION: share of enemy damage the player avoids by moving and
     * dashing (every class has a dash, combat epic #1167).
     */
    avoidance: number;
    /**
     * ASSUMPTION: spell damage as a share of auto-attack damage (1 = spells
     * double the player's DPS). Spells scale with magic power, which gear adds
     * to like attack power, so the share is held flat.
     */
    spellShare: number;
    /**
     * ASSUMPTION: how a gear stat pool splits (pool units, see
     * src/lib/statConversion.ts): offence → attack power (/2), defence (/2),
     * health (×4). Shares sum to 1.
     */
    gearSplit: { offence: number; defence: number; health: number };
    /** ASSUMPTION: seconds walking/aggroing between encounters. */
    travelSeconds: number;
    /** ASSUMPTION: an average encounter may cost at most this share of max health. */
    healthBudget: number;
    /**
     * ASSUMPTION: coins spent per gear tier upgrade = 4 slots × price × this
     * factor per tier (armory stock rarely shows epic/legendary: 9% / 1% of
     * rolls, so most of the cost is waiting and rerolling).
     */
    gearAvailability: Record<GearTier, number>;
    /** Flat stats gained per level (the game's LEVEL_STAT_GAINS; magic power rides on spellShare). */
    perLevel: { attack_power: number; health_max: number; defence: number };
    /** Stat pool per slot of each gear tier (armory mid-band by default). */
    gearPool: Record<GearTier, number>;
}

export const DEFAULT_SIM_OPTIONS: SimOptions = {
    playerClass: "warrior",
    xpForLevel,
    biomes: BIOME_IDS.map((id: BiomeId) => ({
        id,
        band: LEVEL_BANDS[id],
        species: [...BIOMES[id].enemies],
    })),
    avoidance: 0.2,
    spellShare: 1,
    gearSplit: { offence: 0.5, defence: 0.25, health: 0.25 },
    travelSeconds: 6,
    healthBudget: 0.5,
    gearAvailability: { none: 0, common: 1, fine: 1, rare: 1.5, epic: 3, legendary: 10 },
    perLevel: {
        attack_power: LEVEL_STAT_GAINS.attack_power,
        health_max: LEVEL_STAT_GAINS.health_max,
        defence: LEVEL_STAT_GAINS.defence,
    },
    gearPool: GEAR_POOL,
};

export interface PlayerPower {
    dps: number;
    health: number;
    defence: number;
    regenPerSecond: number;
}

/** The player's effective combat numbers at `level` wearing a full `gear` set. */
export function playerPower(level: number, gear: GearTier, o: SimOptions): PlayerPower {
    const base = CHARACTER_BASE_STATS[o.playerClass];
    const pool = o.gearPool[gear] * SLOTS;
    const gained = level - 1;
    const attackPower =
        base.attack_power + (pool * o.gearSplit.offence) / 2 + o.perLevel.attack_power * gained;
    const crit = base.critical_chance / 100;
    const auto = (attackPower * (1 + crit * 0.5)) / base.attack_speed;
    return {
        dps: auto * (1 + o.spellShare),
        health: base.health_max + pool * o.gearSplit.health * 4 + o.perLevel.health_max * gained,
        defence: base.defence + (pool * o.gearSplit.defence) / 2 + o.perLevel.defence * gained,
        regenPerSecond: base.health_regen_value / base.health_regen_rate,
    };
}

export interface Zone {
    biome: string;
    /** Distance fraction, 0 at the start to 1 at the far edge. */
    fraction: number;
    multiplier: number;
    enemyLevel: number;
    /** Expected per-enemy numbers at this spot, after difficulty. */
    health: number;
    dps: number;
    xp: number;
    coins: number;
    /** Expected enemies per encounter. */
    groupSize: number;
}

const avg = (range: readonly [number, number]) => (range[0] + range[1]) / 2;

/** Expected enemy and encounter numbers at `fraction` of the way across a biome. */
export function zoneAt(biome: SimOptions["biomes"][number], fraction: number, o: SimOptions): Zone {
    const [start, end] = biome.band;
    const level = start + (end - start) * fraction;
    const multiplier = statMultiplierForLevel(level);
    const rows = biome.species.map((id) => SPECIES[id]!);
    const weights = speciesWeights(
        rows.map((r) => r.tier),
        fraction
    );
    const total = weights.reduce((s, w) => s + w, 0);
    const mean = (f: (r: EnemyRow) => number) =>
        rows.reduce((s, r, i) => s + f(r) * weights[i]!, 0) / total;
    const health = mean((r) => r.health_max) * multiplier;
    const rate = (r: EnemyRow, name: string) =>
        (r.loot_table.find((l) => l.name === name)?.rate ?? 0) / 100;
    const coins =
        mean((r) => (rate(r, "coin") * 1 + rate(r, "gem") * 5) * r.coin_multiplier) * multiplier;

    const pack =
        SPAWN_CONFIG_WEIGHTS.pack + (PACK_WEIGHT_AT_EDGE - SPAWN_CONFIG_WEIGHTS.pack) * fraction;
    const group = SPAWN_CONFIG_WEIGHTS.group - (pack - SPAWN_CONFIG_WEIGHTS.pack);
    const pair = SPAWN_CONFIG_WEIGHTS.pair;
    const groupSize =
        (group * avg(GROUP_SIZE) + pair * 2 + pack * avg(PACK_SIZE)) / (group + pair + pack);

    return {
        biome: biome.id,
        fraction,
        multiplier,
        enemyLevel: Math.round(level),
        health,
        dps: mean((r) => r.damage / r.attack_speed) * multiplier * (1 - o.avoidance),
        xp: killXp(health, level),
        coins,
        groupSize,
    };
}

export interface Encounter {
    seconds: number;
    damageTaken: number;
    safe: boolean;
}

/**
 * One average encounter fought one enemy at a time: the alive count falls by
 * one per kill, so incoming damage is enemy DPS × time-per-kill × n(n+1)/2,
 * mitigated as `mitigateIncoming` does, less regen. Then rest to full.
 */
export function encounter(zone: Zone, p: PlayerPower, o: SimOptions): Encounter {
    const n = zone.groupSize;
    const perKill = zone.health / p.dps;
    const fight = perKill * n;
    const mitigation = 100 / (100 + p.defence);
    const raw = zone.dps * perKill * ((n * (n + 1)) / 2) * mitigation;
    const damageTaken = Math.max(0, raw - p.regenPerSecond * fight);
    const rest = damageTaken / p.regenPerSecond;
    return {
        seconds: o.travelSeconds + fight + rest,
        damageTaken,
        safe: damageTaken <= p.health * o.healthBudget,
    };
}

export interface FarmSpot {
    zone: Zone;
    xpPerHour: number;
    coinsPerHour: number;
}

const FRACTION_STEPS = 20;

/** Every zone sampled across every biome, easiest first. */
export function allZones(o: SimOptions): Zone[] {
    return o.biomes.flatMap((b) =>
        Array.from({ length: FRACTION_STEPS + 1 }, (_, i) => zoneAt(b, i / FRACTION_STEPS, o))
    );
}

/**
 * The safe zone with the best XP/hour for a `level` player (after XP falloff),
 * or the easiest if none is safe.
 */
export function bestFarm(p: PlayerPower, zones: Zone[], o: SimOptions, level = 1): FarmSpot {
    const spotAt = (zone: Zone): FarmSpot => {
        const perHour = 3600 / encounter(zone, p, o).seconds;
        const xp = zone.xp * xpFalloff(level, zone.enemyLevel);
        return {
            zone,
            xpPerHour: xp * zone.groupSize * perHour,
            coinsPerHour: zone.coins * zone.groupSize * perHour,
        };
    };
    let best: FarmSpot | undefined;
    for (const zone of zones) {
        if (!encounter(zone, p, o).safe) continue;
        const spot = spotAt(zone);
        if (!best || spot.xpPerHour > best.xpPerHour) best = spot;
    }
    return best ?? spotAt(zones[0]!);
}

/** The furthest-out (highest multiplier) zone this player can fight safely. */
export function furthestSafe(p: PlayerPower, zones: Zone[], o: SimOptions): Zone | undefined {
    return zones
        .filter((z) => encounter(z, p, o).safe)
        .reduce<Zone | undefined>((a, z) => (!a || z.multiplier > a.multiplier ? z : a), undefined);
}

export interface LevelRow {
    level: number;
    gear: GearTier;
    biome: string;
    fraction: number;
    enemyLevel: number;
    xpPerKill: number;
    killsForLevel: number;
    minutesForLevel: number;
    cumulativeHours: number;
}

/**
 * Levels 1 → cap. The player farms the best safe spot for their power and
 * buys the next gear tier (all four slots) as soon as coins allow.
 */
export function simulate(o: SimOptions = DEFAULT_SIM_OPTIONS): LevelRow[] {
    const zones = allZones(o);
    const rows: LevelRow[] = [];
    let hours = 0;
    let coins = 0;
    let gearIndex = 0;
    for (let level = 1; level < MAX_PLAYER_LEVEL; level++) {
        let xpLeft = o.xpForLevel(level);
        let minutes = 0;
        let kills = 0;
        let spot = bestFarm(playerPower(level, GEAR_TIERS[gearIndex]!, o), zones, o, level);
        // Step through the level a slice at a time, so a gear upgrade mid-level
        // moves the farm spot.
        // A player with nothing left that pays XP stalls: stop counting.
        while (xpLeft > 1e-9 && spot.xpPerHour > 0) {
            const sliceHours = Math.min(xpLeft / spot.xpPerHour, 0.05);
            xpLeft -= spot.xpPerHour * sliceHours;
            coins += spot.coinsPerHour * sliceHours;
            kills +=
                (spot.xpPerHour * sliceHours) /
                Math.max(spot.zone.xp * xpFalloff(level, spot.zone.enemyLevel), 1e-9);
            minutes += sliceHours * 60;
            const next = GEAR_TIERS[gearIndex + 1];
            if (next) {
                const price = SLOTS * GEAR_COST[next] * o.gearAvailability[next];
                if (coins >= price) {
                    coins -= price;
                    gearIndex++;
                    spot = bestFarm(playerPower(level, next, o), zones, o, level);
                }
            }
        }
        hours += minutes / 60;
        rows.push({
            level,
            gear: GEAR_TIERS[gearIndex]!,
            biome: spot.zone.biome,
            fraction: spot.zone.fraction,
            enemyLevel: spot.zone.enemyLevel,
            xpPerKill: spot.zone.xp,
            killsForLevel: kills,
            minutesForLevel: minutes,
            cumulativeHours: hours,
        });
    }
    return rows;
}

export interface ReachRow {
    gear: GearTier;
    furthest?: Zone;
    /** Whether the hardest spot in the game (last biome's far edge) is safe. */
    clearsHardest: boolean;
}

/** How far each gear tier can push, at level 1 power (level adds no stats by default). */
export function reachByGear(o: SimOptions = DEFAULT_SIM_OPTIONS, level = 1): ReachRow[] {
    const zones = allZones(o);
    const hardest = zones.reduce((a, z) => (z.multiplier > a.multiplier ? z : a));
    return GEAR_TIERS.map((gear) => {
        const p = playerPower(level, gear, o);
        return {
            gear,
            furthest: furthestSafe(p, zones, o),
            clearsHardest: encounter(hardest, p, o).safe,
        };
    });
}

/** Pacing targets (maintainer, 2026-12-23): level and hours at each biome boss. */
export const PACING_TARGETS = [
    { milestone: "Forest boss", level: 20, hours: 2 },
    { milestone: "Desert boss", level: 35, hours: 6 },
    { milestone: "Tundra boss / Ascension", level: 50, hours: 12 },
] as const;

/** How far simulated hours may miss a pacing target, either way, and still pass. */
export const PACING_TOLERANCE = 0.25;

export interface PacingRow {
    milestone: string;
    level: number;
    target: number;
    hours: number;
    pass: boolean;
}

/** Simulated hours to reach each pacing target's level, against the target. */
export function pacing(o: SimOptions = DEFAULT_SIM_OPTIONS): PacingRow[] {
    const rows = simulate(o);
    return PACING_TARGETS.map(({ milestone, level, hours: target }) => {
        // Row `level - 1` is the level-up into `level`.
        const hours = rows.find((r) => r.level === level - 1)?.cumulativeHours ?? Infinity;
        return {
            milestone,
            level,
            target,
            hours,
            pass: Math.abs(hours - target) <= target * PACING_TOLERANCE,
        };
    });
}
