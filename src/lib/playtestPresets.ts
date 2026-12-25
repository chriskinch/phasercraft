import { v4 as uuid } from "uuid";
import type { BiomeId } from "@/scenes/biomes/biomes";
import { colorForQuality } from "@/lib/armoryClient";
import { GEAR_POOL, type GearTier } from "@/lib/progressionSim";
import { EQUIPMENT_SLOTS, ITEM_CATEGORIES, STAT_NAMES, type LootItem } from "@/types/game";

// God-mode playtest presets (#1152): jump to a point in progression in the
// sandbox slot. Level and gear follow the goals spec's bands; coins are
// placeholders for tuning. Biome unlocks follow the spec's preset table;
// quest progress joins when that system lands (#1165).

export interface PlaytestPreset {
    id: string;
    label: string;
    level: number;
    gear: GearTier;
    coins: number;
    /** Biomes open (#1155); every boss before the last of them counts as killed. */
    unlocked: readonly BiomeId[];
}

const FOREST: readonly BiomeId[] = ["forest"];
const TO_DESERT: readonly BiomeId[] = ["forest", "desert"];
const ALL: readonly BiomeId[] = ["forest", "desert", "tundra"];

export const PLAYTEST_PRESETS: readonly PlaytestPreset[] = [
    { id: "new-player", label: "New player", level: 1, gear: "none", coins: 0, unlocked: FOREST },
    {
        id: "forest-boss",
        label: "Forest boss",
        level: 20,
        gear: "fine",
        coins: 2000,
        unlocked: FOREST,
    },
    {
        id: "desert-start",
        label: "Desert start",
        level: 15,
        gear: "fine",
        coins: 1500,
        unlocked: TO_DESERT,
    },
    {
        id: "desert-boss",
        label: "Desert boss",
        level: 35,
        gear: "epic",
        coins: 8000,
        unlocked: TO_DESERT,
    },
    {
        id: "tundra-start",
        label: "Tundra start",
        level: 30,
        gear: "rare",
        coins: 6000,
        unlocked: ALL,
    },
    {
        id: "tundra-boss",
        label: "Tundra boss",
        level: 50,
        gear: "legendary",
        coins: 20000,
        unlocked: ALL,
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

/** A full four-slot set at `tier`; none for "none". */
export function presetGear(tier: GearTier): LootItem[] {
    if (tier === "none") return [];
    const per_stat = Math.round(GEAR_POOL[tier] / 2);
    return PIECES.map((piece) => {
        const id = uuid();
        return {
            __typename: "Item",
            id,
            uuid: id,
            name: piece.name,
            category: piece.category,
            set: piece.set,
            icon: piece.icon,
            cost: 0,
            color: colorForQuality(tier),
            stats: piece.stats.map((name) => ({ id: uuid(), name, value: per_stat })),
        };
    });
}
