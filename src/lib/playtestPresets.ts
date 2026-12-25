import { v4 as uuid } from "uuid";
import type { BiomeId } from "@/scenes/biomes/biomes";
import { colorForQuality } from "@/lib/armoryClient";
import { GEAR_POOL, type GearTier } from "@/lib/progressionSim";
import { EQUIPMENT_SLOTS, ITEM_CATEGORIES, STAT_NAMES, type LootItem } from "@/types/game";

// God-mode playtest presets (#1152): jump to a point in progression in the
// sandbox slot. Level and gear follow the goals spec's bands; coins are
// placeholders for tuning. Biome unlocks follow the spec's preset table;
// quest progress: milestones 1..questsPaid paid, the rest open (#1165).

export interface PlaytestPreset {
    id: string;
    label: string;
    level: number;
    gear: GearTier;
    coins: number;
    /** Biomes open (#1155); every boss before the last of them counts as killed. */
    unlocked: readonly BiomeId[];
    /** Quest board milestones 1..questsPaid count as paid (goals spec table). */
    questsPaid: number;
}

const FOREST: readonly BiomeId[] = ["forest"];
const TO_DESERT: readonly BiomeId[] = ["forest", "desert"];
const ALL: readonly BiomeId[] = ["forest", "desert", "tundra"];

export const PLAYTEST_PRESETS: readonly PlaytestPreset[] = [
    {
        id: "new-player",
        label: "New player",
        level: 1,
        gear: "none",
        coins: 0,
        unlocked: FOREST,
        questsPaid: 0,
    },
    {
        id: "forest-boss",
        label: "Forest boss",
        level: 20,
        gear: "fine",
        coins: 2000,
        unlocked: FOREST,
        questsPaid: 9,
    },
    {
        id: "desert-start",
        label: "Desert start",
        level: 15,
        gear: "fine",
        coins: 1500,
        unlocked: TO_DESERT,
        questsPaid: 10,
    },
    {
        id: "desert-boss",
        label: "Desert boss",
        level: 35,
        gear: "epic",
        coins: 8000,
        unlocked: TO_DESERT,
        questsPaid: 11,
    },
    {
        id: "tundra-start",
        label: "Tundra start",
        level: 30,
        gear: "rare",
        coins: 6000,
        unlocked: ALL,
        questsPaid: 12,
    },
    {
        id: "tundra-boss",
        label: "Tundra boss",
        level: 50,
        gear: "legendary",
        coins: 20000,
        unlocked: ALL,
        questsPaid: 13,
    },
];

// One piece per slot. Each splits its tier's stat pool (GEAR_POOL, the
// armory's mid-band, also what the progression sim assumes) evenly over two
// stats, so a preset's gear matches the sim's picture of that tier.
const PIECES = [
    {
        set: EQUIPMENT_SLOTS.WEAPON,
        category: ITEM_CATEGORIES.SWORD,
        icon: "sword_7",
        name: "Playtest Blade",
        stats: [STAT_NAMES.ATTACK_POWER, STAT_NAMES.MAGIC_POWER],
    },
    {
        set: EQUIPMENT_SLOTS.BODY,
        category: ITEM_CATEGORIES.ARMOR,
        icon: "armor_12",
        name: "Playtest Armour",
        stats: [STAT_NAMES.DEFENCE, STAT_NAMES.HEALTH_MAX],
    },
    {
        set: EQUIPMENT_SLOTS.HELM,
        category: ITEM_CATEGORIES.HELMET,
        icon: "helmet_14",
        name: "Playtest Helm",
        stats: [STAT_NAMES.HEALTH_MAX, STAT_NAMES.DEFENCE],
    },
    {
        set: EQUIPMENT_SLOTS.AMULET,
        category: ITEM_CATEGORIES.AMULET,
        icon: "amulet_1",
        name: "Playtest Amulet",
        stats: [STAT_NAMES.MAGIC_POWER, STAT_NAMES.ATTACK_POWER],
    },
] as const;

function makePiece(piece: (typeof PIECES)[number], tier: GearTier, name: string, cost: number) {
    const per_stat = Math.round(GEAR_POOL[tier] / 2);
    const id = uuid();
    return {
        __typename: "Item",
        id,
        uuid: id,
        name,
        category: piece.category,
        set: piece.set,
        icon: piece.icon,
        cost,
        color: colorForQuality(tier),
        stats: piece.stats.map((stat) => ({ id: uuid(), name: stat, value: per_stat })),
    } as LootItem;
}

/** A full four-slot set at `tier`; none for "none". */
export function presetGear(tier: GearTier): LootItem[] {
    if (tier === "none") return [];
    return PIECES.map((piece) => makePiece(piece, tier, piece.name, 0));
}

// Sell value is a third of cost, as for any gear.
const REWARD_COST: Record<GearTier, number> = {
    none: 0,
    common: 30,
    fine: 60,
    rare: 120,
    epic: 240,
    legendary: 480,
};

/** One reward piece for `set` at `tier` (quest board #1165), sellable like a drop. */
export function rewardGear(set: "body" | "weapon", tier: Exclude<GearTier, "none">): LootItem {
    const piece = PIECES.find((p) => p.set === set)!;
    const label = tier[0]!.toUpperCase() + tier.slice(1);
    return makePiece(
        piece,
        tier,
        `${label} ${set === "body" ? "Jerkin" : "Blade"}`,
        REWARD_COST[tier]
    );
}
