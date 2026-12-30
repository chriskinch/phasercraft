import type { Scene, GameObjects, Math as PhaserMath, Types, Physics, Tilemaps } from "phaser";
import type Player from "@entities/Player/Player";
import type Enemy from "@entities/Enemy/Enemy";
import type { AnySchool, SchoolType } from "@/config/classes";
import type enemySpecies from "@config/enemies";
import type { BaneKind, BaneRequest } from "@entities/UI/baneDefs";
import type { EpicAugmentId, LegendaryAugmentId } from "./augments";
import type { Role } from "@entities/Enemy/roles/roles";

// The object Arcade physics passes to collide/overlap callbacks. Mirrors the
// union in `Phaser.Types.Physics.Arcade.ArcadePhysicsCallback`; callbacks accept
// this (so they satisfy the callback signature) then narrow to the real entity.
export type ArcadeCollisionObject =
    | Types.Physics.Arcade.GameObjectWithBody
    | Physics.Arcade.Body
    | Physics.Arcade.StaticBody
    | Tilemaps.Tile;

export const EQUIPMENT_SLOTS = {
    AMULET: "amulet",
    BODY: "body",
    HELM: "helm",
    WEAPON: "weapon",
} as const;

export const ITEM_CATEGORIES = {
    AMULET: "amulet",
    ARMOR: "armor",
    AXE: "axe",
    BOW: "bow",
    GEM: "gem",
    HELMET: "helmet",
    MISC: "misc",
    STAFF: "staff",
    SWORD: "sword",
} as const;

export const STAT_NAMES = {
    ATTACK_POWER: "attack_power",
    ATTACK_SPEED: "attack_speed",
    MAGIC_POWER: "magic_power",
    CRITICAL_CHANCE: "critical_chance",
    SPEED: "speed",
    DEFENCE: "defence",
    HEALTH_MAX: "health_max",
    HEALTH_REGEN_RATE: "health_regen_rate",
    HEALTH_REGEN_VALUE: "health_regen_value",
} as const;

export const UI_MENUS = {
    ARCANUM: "arcanum",
    ARMORY: "armory",
    CHARACTER: "character",
    EQUIPMENT: "equipment",
    SAVE: "save",
    SELECT: "select",
    SYSTEM: "system",
} as const;

export const COMBAT_TYPES = {
    MELEE: "melee",
    RANGED: "ranged",
    HEALER: "healer",
} as const;

export const PLAYER_CLASSES = {
    CLERIC: "cleric",
    MAGE: "mage",
    OCCULTIST: "occultist",
    RANGER: "ranger",
    WARRIOR: "warrior",
} as const;

export const SAVE_SLOTS = {
    SLOT_A: "slot_a",
    SLOT_B: "slot_b",
    SLOT_C: "slot_c",
} as const;

export const GAME_BALANCE = {
    RESTOCK_AMOUNT: 45,
    DEFAULT_PLAYER_SPEED: 100,
    CRITICAL_MULTIPLIER: 1.5,
    BASE_KNOCKBACK_MULTIPLIER: 200,
    DEFAULT_LOOT_GRID_COLS: 4,
    ARMORY_LOOT_GRID_COLS: 6,
    MAX_VELOCITY: 10000,
    COIN_VELOCITY_RANGE: { MIN: 25, MAX: 50 },
    COIN_DRAG: 100,
    SPELL_BASE_DAMAGE: {
        FIREBALL: 45,
        FROSTBOLT: 35,
        HEAL: 150,
        SMITE: 30,
        CONSECRATION: 5,
        CONSECRATION_TICK: 3,
        WHIRLWIND: 30,
        MULTISHOT: 30,
        EARTH_SHIELD: 10,
        SIPHON_SOUL: 10,
        FAITH: 20,
        MANA_SHIELD: 130,
    },
    SPELL_BUFFS: {
        ENRAGE_CRIT_BONUS: 10,
        ENRAGE_ATTACK_BONUS: 0.2,
        ENRAGE_REGEN_BONUS: 1.0,
        ENRAGE_REGEN_RATE_BONUS: -0.25,
        POWER_INFUSION_CRIT_BONUS: 10,
        POWER_INFUSION_ATTACK_BONUS: 0.2,
        POWER_INFUSION_MAGIC_BONUS: 0.2,
        POWER_INFUSION_SPEED_BONUS: 0.1,
        FROSTBOLT_SLOW: -0.5,
    },
} as const;

// Stackable crafting components (the non-currency loot routed through `Crafting`).
// Single source of truth for each type's stack ceiling, sell value, icon frame,
// display name and shop-tooltip flavour text. `stackMax`/`sellValue` are
// placeholder balance values — tune in review.
export const COMPONENT_DEFS: Record<ComponentType, ComponentDef> = {
    scrap: {
        stackMax: 99,
        sellValue: 2,
        icon: "scrap",
        name: "Scrap",
        lore: "Bent iron from a broken fence. Nobody misses it.",
        description: "Bent nails and busted buckles. One smith's junk is another's jackpot.",
    },
    cloth: {
        stackMax: 99,
        sellValue: 3,
        icon: "cloth",
        name: "Cloth",
        lore: "A scrap of old tunic. It has seen better days.",
        description: "Softer than it looks, tougher than it smells. Great for patching heroes.",
    },
    ichor: {
        stackMax: 20,
        sellValue: 8,
        icon: "ichor",
        name: "Ichor",
        lore: "Sticky, dark and faintly warm. Best not to ask where it came from.",
        description: "Still faintly glowing. Try not to think about where it came from.",
    },
    bone: {
        stackMax: 99,
        sellValue: 2,
        icon: "bone",
        name: "Bone",
        lore: "Picked clean by crows. Still sturdy enough to be useful.",
        description: "Ethically sourced from things that were already trying to eat you.",
    },
    // Monster parts (#630) — hunt-only signature drops. stackMax/sellValue scale
    // with the species' tier (see MONSTER_PART_SOURCES): placeholder balance.
    "spore-cap": {
        stackMax: 50,
        sellValue: 5,
        icon: "spore-cap",
        name: "Spore Cap",
        lore: "Plucked off a fungant mid-waddle. It is still puffing, quietly, out of spite.",
        description: "Breathe through your mouth. Actually, don't breathe at all.",
    },
    "gnome-cap": {
        stackMax: 50,
        sellValue: 5,
        icon: "gnome-cap",
        name: "Gnome Cap",
        lore: "The point is load-bearing. Without it, a gnome is just a short man with opinions.",
        description: "Pointy, red and slightly damp. Smells faintly of mushrooms and grudges.",
    },
    "boar-tusk": {
        stackMax: 50,
        sellValue: 5,
        icon: "boar-tusk",
        name: "Boar Tusk",
        lore: "Curved, chipped and very sure of itself. The boar was too.",
        description: "Prised from a boar that charged first and thought never.",
    },
    "fairy-dust": {
        stackMax: 50,
        sellValue: 5,
        icon: "fairy-dust",
        name: "Fairy Dust",
        lore: "Sparkles in the dark and stains everything it touches. Forever.",
        description: "Sneezing is not recommended. You will float, briefly.",
    },
    "mycelium-heart": {
        stackMax: 20,
        sellValue: 12,
        icon: "mycelium-heart",
        name: "Mycelium Heart",
        lore: "Still beating, in a slow, fungal sort of way. Try not to get attached.",
        description: "The fungiant had one after all. Rooty, warm and a little bit sad.",
    },
    "bandit-sash": {
        stackMax: 50,
        sellValue: 5,
        icon: "bandit-sash",
        name: "Bandit Sash",
        lore: "Stolen, then stolen back. Now it is yours, for as long as that lasts.",
        description: "Frayed, faded and full of loose change from people who didn't consent.",
    },
    "orc-tooth": {
        stackMax: 20,
        sellValue: 12,
        icon: "orc-tooth",
        name: "Orc Tooth",
        lore: "Orcs never floss. This one never will again.",
        description: "Big, yellow and still a bit bitey. Mind your fingers.",
    },
    "bog-eye": {
        stackMax: 20,
        sellValue: 12,
        icon: "bog-eye",
        name: "Bog Eye",
        lore: "It blinks when you aren't looking. You are always not looking.",
        description: "Fresh from the swamp and still watching. Store lid-side down.",
    },
    "devil-tail": {
        stackMax: 10,
        sellValue: 25,
        icon: "devil-tail",
        name: "Devil Tail",
        lore: "Twitches whenever someone nearby tells a lie. It never stops twitching.",
        description: "Pointy at one end, furious at the other. Handle with oven gloves.",
    },
    "dino-scale": {
        stackMax: 10,
        sellValue: 25,
        icon: "dino-scale",
        name: "Dino Scale",
        lore: "Older than the town, harder than the walls and twice as smug.",
        description: "Prehistoric armour plating. The dinosaur no longer needs it.",
    },
    "ice-shuriken": {
        stackMax: 20,
        sellValue: 12,
        icon: "ice-shuriken",
        name: "Ice Shuriken",
        lore: "Never melts, never misses — the ninja did both, eventually.",
        description: "Sharp, cold and silent. Pocket at your own risk.",
    },
    "gel-core": {
        stackMax: 20,
        sellValue: 12,
        icon: "gel-core",
        name: "Gel Core",
        lore: "The wobbly bit at the middle of the wobbly bit. Still wobbling.",
        description: "Squishy, glowing and almost certainly not edible. Almost.",
    },
    "troll-hide": {
        stackMax: 10,
        sellValue: 25,
        icon: "troll-hide",
        name: "Troll Hide",
        lore: "Regrows if you leave it in the rain. The troll does not.",
        description: "Thick as a wall and twice as warm. Smells exactly like a troll.",
    },
    "rune-shard": {
        stackMax: 10,
        sellValue: 35,
        icon: "rune-shard",
        name: "Rune Shard",
        lore: "A splinter of a hexer's spell. It hums a tune nobody taught it.",
        description: "Faintly cursed, mostly harmless. Mostly.",
    },
    "grave-dust": {
        stackMax: 5,
        sellValue: 60,
        icon: "grave-dust",
        name: "Grave Dust",
        lore: "What the bonecaller kept in its pockets. Someone, once, probably.",
        description: "Rare, ghostly and very much somebody's grandmother. Sell with respect.",
    },
};

// Every component type, as a runtime array (the union `ComponentType` is
// compile-time only). The Merchant's buy list is MERCHANT_PART_TYPES below.
export const COMPONENT_TYPES = Object.keys(COMPONENT_DEFS) as ComponentType[];

// Which creature drops each monster part, and that species' tier (1–6) — the
// tier sets the part's rarity in LOOT_RARITY (src/lib/lootRarity.ts).
export const MONSTER_PART_SOURCES: Record<MonsterPartType, { species: string; tier: number }> = {
    "spore-cap": { species: "fungant", tier: 1 },
    "gnome-cap": { species: "gnome", tier: 1 },
    "boar-tusk": { species: "boar", tier: 2 },
    "fairy-dust": { species: "fairy", tier: 2 },
    "mycelium-heart": { species: "fungiant", tier: 3 },
    "bandit-sash": { species: "bandit", tier: 2 },
    "orc-tooth": { species: "orc", tier: 3 },
    "bog-eye": { species: "bog-horror", tier: 3 },
    "devil-tail": { species: "devil", tier: 4 },
    "dino-scale": { species: "dinosaur", tier: 4 },
    "ice-shuriken": { species: "frost-ninja", tier: 3 },
    "gel-core": { species: "gel-slime", tier: 3 },
    "troll-hide": { species: "troll", tier: 4 },
    "rune-shard": { species: "hexer", tier: 5 },
    "grave-dust": { species: "bonecaller", tier: 6 },
};

export const MONSTER_PART_TYPES = Object.keys(MONSTER_PART_SOURCES) as MonsterPartType[];

export const isMonsterPart = (type: ComponentType): type is MonsterPartType =>
    Object.hasOwn(MONSTER_PART_SOURCES, type);

// What the Merchant stocks: every part except monster parts, which are
// hunt-only (they can still be sold to him).
export const MERCHANT_PART_TYPES = COMPONENT_TYPES.filter(
    (type): type is BaseComponentType => !isMonsterPart(type)
);

// Buying a part at the merchant costs a multiple of its sell value: a standard
// shop margin so buying back is dearer than selling, and so hunting for parts
// stays worthwhile. Placeholder balance value — tune in review.
export const COMPONENT_BUY_MULTIPLIER = 3;
export const componentBuyPrice = (type: ComponentType): number =>
    COMPONENT_DEFS[type].sellValue * COMPONENT_BUY_MULTIPLIER;

// --- Merchant stock rotation --------------------------------------------------
// The Merchant's Parts stock re-rolls on a fixed real-time cycle, aligned to the
// wall clock so the same window shows the same stock across a reload ("time of
// day") and every client agrees without persisting anything. Gear stock is
// session-lived and does NOT use any of this — it only tracks what the player
// sold. All placeholder balance values — tune in review.
export const MERCHANT_RESTOCK_MS = 10 * 60 * 1000; // 10 minutes
export const MERCHANT_MAX_STOCK = 10; // ceiling for a random restock roll

// Which restock window `now` falls in. Rolls over every MERCHANT_RESTOCK_MS,
// which is the signal the shop uses to forget the run's sold/bought part counts.
export const merchantWindow = (now: number): number => Math.floor(now / MERCHANT_RESTOCK_MS);

// Milliseconds left in the current window, for the "refreshes in" countdown.
export const merchantRestockRemaining = (now: number): number =>
    MERCHANT_RESTOCK_MS - (now % MERCHANT_RESTOCK_MS);

// Deterministic base stock (0..MERCHANT_MAX_STOCK inclusive) for a part type in a
// given window. A tiny FNV-1a hash of `window:type` gives a stable spread with
// nothing stored — not security-sensitive, just needs to look random per window.
export const merchantPartsBase = (window: number, type: ComponentType): number =>
    fnv1a(`${window}:${type}`) % (MERCHANT_MAX_STOCK + 1);

// FNV-1a over a string, as an unsigned 32-bit int: the shops' stable per-window spread.
function fnv1a(key: string): number {
    let h = 2166136261;
    for (let i = 0; i < key.length; i++) {
        h = Math.imul(h ^ key.charCodeAt(i), 16777619);
    }
    return h >>> 0;
}

export const ITEM_QUALITY_WEIGHTS = {
    AMULET: 3,
    ARMOR: 30,
    AXE: 40,
    BOW: 6,
    GEM: 10,
    HELMET: 50,
    MISC: 12,
    STAFF: 3,
    SWORD: 24,
} as const;

export const CHARACTER_BASE_STATS = {
    [PLAYER_CLASSES.CLERIC]: {
        [STAT_NAMES.ATTACK_POWER]: 30,
        [STAT_NAMES.ATTACK_SPEED]: 1.1,
        [STAT_NAMES.MAGIC_POWER]: 50,
        [STAT_NAMES.CRITICAL_CHANCE]: 6,
        [STAT_NAMES.SPEED]: 100,
        [STAT_NAMES.DEFENCE]: 25,
        [STAT_NAMES.HEALTH_MAX]: 800,
        [STAT_NAMES.HEALTH_REGEN_VALUE]: 10,
        [STAT_NAMES.HEALTH_REGEN_RATE]: 1,
    },
    [PLAYER_CLASSES.MAGE]: {
        [STAT_NAMES.ATTACK_POWER]: 35,
        [STAT_NAMES.ATTACK_SPEED]: 1,
        [STAT_NAMES.MAGIC_POWER]: 80,
        [STAT_NAMES.CRITICAL_CHANCE]: 10,
        [STAT_NAMES.SPEED]: 100,
        [STAT_NAMES.DEFENCE]: 20,
        [STAT_NAMES.HEALTH_MAX]: 800,
        [STAT_NAMES.HEALTH_REGEN_VALUE]: 10,
        [STAT_NAMES.HEALTH_REGEN_RATE]: 1,
    },
    [PLAYER_CLASSES.OCCULTIST]: {
        [STAT_NAMES.ATTACK_POWER]: 30,
        [STAT_NAMES.ATTACK_SPEED]: 1.2,
        [STAT_NAMES.MAGIC_POWER]: 60,
        [STAT_NAMES.CRITICAL_CHANCE]: 8,
        [STAT_NAMES.SPEED]: 100,
        [STAT_NAMES.DEFENCE]: 30,
        [STAT_NAMES.HEALTH_MAX]: 1000,
        [STAT_NAMES.HEALTH_REGEN_VALUE]: 12,
        [STAT_NAMES.HEALTH_REGEN_RATE]: 0.9,
    },
    [PLAYER_CLASSES.RANGER]: {
        [STAT_NAMES.ATTACK_POWER]: 40,
        [STAT_NAMES.ATTACK_SPEED]: 0.9,
        [STAT_NAMES.MAGIC_POWER]: 30,
        [STAT_NAMES.CRITICAL_CHANCE]: 13,
        [STAT_NAMES.SPEED]: 100,
        [STAT_NAMES.DEFENCE]: 15,
        [STAT_NAMES.HEALTH_MAX]: 1000,
        [STAT_NAMES.HEALTH_REGEN_VALUE]: 10,
        [STAT_NAMES.HEALTH_REGEN_RATE]: 1,
    },
    [PLAYER_CLASSES.WARRIOR]: {
        [STAT_NAMES.ATTACK_POWER]: 50,
        [STAT_NAMES.ATTACK_SPEED]: 1,
        [STAT_NAMES.MAGIC_POWER]: 10,
        [STAT_NAMES.CRITICAL_CHANCE]: 10,
        [STAT_NAMES.SPEED]: 100,
        [STAT_NAMES.DEFENCE]: 60,
        [STAT_NAMES.HEALTH_MAX]: 1300,
        [STAT_NAMES.HEALTH_REGEN_VALUE]: 15,
        [STAT_NAMES.HEALTH_REGEN_RATE]: 0.75,
    },
} as const;

export interface LootItem {
    __typename: string;
    id: string;
    category: string;
    color: string;
    icon: string;
    set: string;
    uuid: string;
    stats: LootStat[];
    cost: number;
    name: string;
}

export interface LootStat {
    name: string;
    value: number;
    id: string;
    adjusted?: number;
    rounded?: number;
    formatted?: string;
    polarity?: number;
    abbreviation?: string;
}

type LootType =
    | "coin"
    | "gem"
    | ComponentType
    | "special"
    | "scroll"
    | "passive"
    | "schematic"
    | "soul-prism"
    | BiomeSpecialId;

// The four generic parts every enemy can drop (and the Merchant sells).
export type BaseComponentType = "scrap" | "cloth" | "ichor" | "bone";

// Monster parts (#630): one signature part per Phase 17 creature, hunt-only.
export type MonsterPartType =
    | "spore-cap"
    | "gnome-cap"
    | "boar-tusk"
    | "fairy-dust"
    | "mycelium-heart"
    | "bandit-sash"
    | "orc-tooth"
    | "bog-eye"
    | "devil-tail"
    | "dino-scale"
    | "ice-shuriken"
    | "gel-core"
    | "troll-hide"
    | "rune-shard"
    | "grave-dust";

// The stackable subset of loot (currency — coin, gem — is excluded; it credits coins
// directly rather than entering the inventory).
export type ComponentType = BaseComponentType | MonsterPartType;

// One stack of a component in the inventory. `quantity` is kept ≤ the type's
// `COMPONENT_DEFS[type].stackMax`; overflow beyond that opens a new stack.
export interface ComponentStack {
    id: string;
    type: ComponentType;
    quantity: number;
}

export interface ComponentDef {
    stackMax: number;
    sellValue: number;
    icon: string;
    name: string;
    // Short flavour blurb shown in the Merchant's buy tooltip.
    description: string;
    // Story text shown in the inventory Parts tooltip.
    lore: string;
}
export interface LootDropRate {
    name: LootType;
    rate: number;
    bonus: number;
}

export interface LootTable extends Array<LootDropRate> {}
export interface PlayerStats {
    [STAT_NAMES.ATTACK_POWER]?: number;
    [STAT_NAMES.ATTACK_SPEED]?: number;
    [STAT_NAMES.MAGIC_POWER]?: number;
    [STAT_NAMES.CRITICAL_CHANCE]?: number;
    [STAT_NAMES.SPEED]?: number;
    [STAT_NAMES.DEFENCE]?: number;
    [STAT_NAMES.HEALTH_MAX]?: number;
    [STAT_NAMES.HEALTH_REGEN_VALUE]?: number;
    [STAT_NAMES.HEALTH_REGEN_RATE]?: number;
    health?: number;
    mana?: number;
    energy?: number;
    rage?: number;
    shield?: number;
    range?: number;
    knockback?: number;
    resource_type?: string;
    resource_max?: number;
    resource_regen_value?: number;
    resource_regen_rate?: number;
    [key: string]: number | string | undefined;
}

export interface PlayerOptions {
    scene: Scene;
    x: number;
    y: number;
    // Fixed spell list (slot order = HUD order) overriding the stored ability
    // loadout; the town passes `[]`. Omitted: the player builds its spells from
    // the store's `abilityLoadout` + `learnedSpells` and follows live changes.
    abilities?: (SpellType | null)[];
    classification: string;
    stats?: PlayerStats;
    resource_type?: string;
    immovable?: boolean;
    // Ranged classes fire their basic attack as a homing projectile.
    attack_projectile?: SpellProjectileConfig;
}

export interface ResourceStats {
    max: number;
    value: number;
    regen_rate: number;
    regen_value: number;
    missing?: number;
}

// Derived from the species keys in config/enemies/, so adding a species is data
// + art only (#622): no type edit needed.
export type EnemyType = keyof typeof enemySpecies;
// Spritesheet keys of enemies that are not species in config/enemies/: the
// ascension trial boss (docs/specs/ascension.md), built by TrialScene.
export type BossKey = "ascension-boss";

// Data-driven enemy abilities (#622), declared per species as `abilities` in
// config/enemies/ and attached on spawn by the registry in
// @entities/Enemy/abilities. A discriminated union by `kind`: each new kind
// adds its interface here, a handler to the registry, a validator and a
// miniboss scaler (src/config/enemyAbilities.ts) — the mapped types there fail
// to compile until all three exist.
//
// enrage: a maintained self-buff (#639) while health is at or below
// `threshold` × max (0 < threshold < 1); speed is multiplied by `speed`.
export interface EnrageAbilityDef {
    kind: "enrage";
    threshold: number;
    speed: number;
}
// haste (#629): allies within `radius` px move `speed` × and attack
// `attack_speed` × as fast while in range (multipliers, ≥ 1); a maintained
// buff (#639) that lapses out of range. Does not stack across hasters: each
// stat takes the strongest.
export interface HasteAbilityDef {
    kind: "haste";
    radius: number;
    speed: number;
    attack_speed: number;
}
// shieldAllies (#629): every `interval` s, allies within `radius` px get an
// absorb shield of `amount` × their max health (0 < amount ≤ 1). It holds until
// broken or the caster goes; a re-cast refreshes it, never stacks.
export interface ShieldAlliesAbilityDef {
    kind: "shieldAllies";
    radius: number;
    interval: number;
    amount: number;
}
// flee (#629): kites like a Ranged enemy, backing off from the player once
// within `distance` px.
export interface FleeAbilityDef {
    kind: "flee";
    distance: number;
}
//
// summon (#628): while aggroed, every `interval` seconds spawns `count` of
// `species` beside the summoner, never letting more than `cap` of its own
// minions live at once. Minions drop no loot and give no XP.
export interface SummonAbilityDef {
    kind: "summon";
    species: EnemyType;
    count: number;
    interval: number;
    /** First cast delay in seconds; defaults to interval. Must be in (0, interval]. */
    initial_delay?: number;
    cap: number;
}
//
// split (#628): on death spawns `count` children of `species`, their sprite
// drawn `scale` times the species' (sprite only, #633), each with `hp` × the parent's max health (0 < hp ≤ 1). Children
// are minions: no loot, no XP.
export interface SplitAbilityDef {
    kind: "split";
    species: EnemyType;
    count: number;
    scale: number;
    hp: number;
}
//
// deathBlast: on death a fuse burns for `fuse_ms` (default 600) under a
// flashing ring, then the corpse blasts everything within `radius` px — the
// player and other enemies alike — for `damage` × the creature's own damage
// stat (so it tracks difficulty). `bane`, if set, lands on a caught player.
export interface DeathBlastAbilityDef {
    kind: "deathBlast";
    radius: number;
    damage: number;
    fuse_ms?: number;
    bane?: BaneRequest;
}
//
// aura (#626): while the player is within `radius` px of the enemy, `damage`
// every `intervalMs`, plus `bane` (refreshed, never stacked) on each tick.
export interface AuraAbilityDef {
    kind: "aura";
    radius: number;
    damage: number;
    intervalMs: number;
    bane?: BaneRequest;
}
//
// onHit: each landed attack (melee swing, or ranged bolt impact) applies the
// player bane `bane` with probability `chance` (0 < chance <= 1). `durationMs`
// overrides the bane's default duration; `magnitude` its strength: damage per
// tick for a DoT bane (poison, burn), the fraction taken off each affected stat
// for a stat bane (slow, weaken: 0.3 = −30%). Both default to BANE_DEFS.
// `every` (a positive integer), if set, limits it to every Nth landed hit,
// starting with the first: hits 1, N+1, 2N+1… (`chance` still rolls on those).
export interface OnHitAbilityDef {
    kind: "onHit";
    bane: BaneKind;
    chance: number;
    every?: number;
    durationMs?: number;
    magnitude?: number;
}
//
// steal (#1099): each of the enemy's attacks to land on the player can take
// `fraction` of the player's coins (rounded down; at least 1, at most `max`,
// never more than they hold), up to `count` times, at most once every
// `cooldown` s. After the last steal it flees: it runs from the player until
// `distance` px away, and again whenever the player closes in. Killed, it drops
// every coin it stole (not when it despawns).
export interface StealAbilityDef {
    kind: "steal";
    fraction: number;
    max: number;
    count: number;
    cooldown: number;
    distance: number;
}
//
// signature (#1170, combat epic #1167): a telegraphed move. When its target is
// within `reach` (default `size`) and it is off cooldown, the enemy holds still
// and a red ground zone fills over `windup` seconds; anything inside when it
// fills (and not dodging with the dash) takes `damage` × the enemy's own
// damage stat plus `effect`. A stun, freeze or knockback during the windup
// cancels it and starts the cooldown (seconds, drawn from `cooldown`).
// Zones: circle (radius `size`, on the enemy or `at: "target"`), line
// (`size` long, `width` wide), cone/halfCircle (radius `size`, `spread`
// degrees), ring (outer radius `size`, `width` thick, a `gap`-degree opening),
// fan (`count` lines `spread` degrees apart). `count` circles at the target
// scatter around it. `charge` runs the enemy along a line zone as it hits;
// `blink` teleports it behind its target before the windup starts.
export type ZoneShape = "circle" | "line" | "cone" | "halfCircle" | "ring" | "fan";
export type SignatureEffect =
    | { kind: "stun" | "root"; seconds: number }
    | { kind: BaneKind; seconds?: number; magnitude?: number };
export interface SignatureAbilityDef {
    kind: "signature";
    name: string;
    shape: ZoneShape;
    size: number;
    width?: number;
    spread?: number;
    gap?: number;
    count?: number;
    at?: "self" | "target";
    reach?: number;
    windup: number;
    damage: number;
    effect?: SignatureEffect;
    cooldown: [number, number];
    charge?: boolean;
    blink?: boolean;
    // How the move reaches its target (#1223): its body while it charges, a
    // weapon's reach from where it stands, a projectile on its line, a lob over
    // obstacles, or the ground zone itself. Defaults to body for a charge and
    // area otherwise.
    connects?: Connects;
}
/** How a signature move reaches its target (#1223). */
export type Connects = "body" | "weapon" | "projectile" | "lob" | "area";
export type AbilityDef =
    | EnrageAbilityDef
    | HasteAbilityDef
    | ShieldAlliesAbilityDef
    | FleeAbilityDef
    | SummonAbilityDef
    | SplitAbilityDef
    | AuraAbilityDef
    | DeathBlastAbilityDef
    | OnHitAbilityDef
    | StealAbilityDef
    | SignatureAbilityDef;
export type AbilityKind = AbilityDef["kind"];
export type AbilityOf<K extends AbilityKind> = Extract<AbilityDef, { kind: K }>;
export type CombatType = "melee" | "ranged" | "healer";
export type TargetType = Enemy | Player | GameObjects.GameObject | { x: number; y: number } | null;
export interface EnemyAttributes {
    damage: number;
    speed: number;
    range: number;
    attack_speed: number;
    health_max: number;
    // Health regen: `health_regen_value` every `health_regen_rate` seconds. The
    // value defaults to 0 (none); scales with difficulty like health (#633).
    health_regen_rate: number;
    health_regen_value?: number;
}
export interface EnemyConfig extends EnemyAttributes {
    type: Capitalize<CombatType>;
    // How tough the species is within the game, 1 (weakest) up (#598): weights
    // which creatures spawn where, and is the mob level schematic drops weight by.
    tier: number;
    coin_multiplier: number;
    // The base schools this species' sealed scrolls come from (1–2;
    // docs/specs/scroll-discovery.md). A miniboss uses its species' schools.
    scroll_schools: SchoolType[];
    loot_table: LootTable;
    // Drops guaranteed on every regular kill on top of `loot_table` (#1148):
    // a POI guardian's reward. Kept out of `loot_table` so its one-off rates
    // stay the mob rates; a miniboss already pins one of each.
    treasure?: LootDropRate["name"][];
    aggro_radius?: number;
    // How it fights (#1174): brute, skirmisher, ranged or support.
    role?: Role;
    // Draws the whole creature — body, hitbox, HUD — this many times over
    // (default 1). Not for creature size: no species may set it
    // (creatureSize.test.ts). A miniboss is
    // drawn at MINIBOSS_SCALE whatever its creature's own scale.
    scale?: number;
    // Draws only the sprite this many times over; the body, hitbox, health bar
    // and label stay regular-sized (#631). Defaults by art family — see
    // spriteScale in config/creatureSize.ts. Ignored for a miniboss.
    sprite_scale?: number;
    // Attached on spawn (#622); none by default. Promotion to miniboss scales
    // their params (MINIBOSS_ABILITY_SCALERS).
    abilities?: AbilityDef[];
}

export interface EnemyOptions {
    scene: Scene;
    type: Capitalize<CombatType>;
    x: number;
    y: number;
    key: EnemyType | BossKey;
    target: Player | Enemy | null;
    types?: Record<string, EnemyAttributes>;
    attributes: EnemyAttributes;
    loot_table: LootTable;
    aggro_radius?: number;
    circling_radius?: number;
    // Its fighting role (#1174); Melee/Ranged/Healer default one from the archetype.
    role?: Role;
    coin_multiplier: number;
    // The species' tier (EnemyConfig): weights which recipe a schematic teaches.
    // Defaults to 1.
    tier?: number;
    active_group: Phaser.GameObjects.Group;
    wave_multiplier?: number;
    // Distance × biome stat multiplier (#596); 1 (the default) leaves stats as is.
    difficulty?: number;
    vector?: EntityWithVector;
    abilities?: AbilityDef[];
    // Set for a summoned minion or split child (#628): no loot, no XP, and
    // `health_max`, when given, replaces its difficulty-scaled max health.
    minion?: MinionOptions;
    // The species' `sprite_scale` (EnemyConfig): the sprite alone, drawn larger.
    sprite_scale?: number;
}

export interface MinionOptions {
    health_max?: number;
}

// How a spell acquires its target when cast:
// - "self":   always the casting player, no target tap needed
// - "enemy":  the selected enemy, else the closest live enemy within
//             castRange (auto-selected), else the next tapped enemy while primed
// - "remote-enemy": selected/tapped enemy without selecting or moving the caster;
//                   no selection primes, floor/self taps clear the remote target
// - "ground": a world point chosen by the next tap while primed
// - "none":   no target at all (PBAoE / auras) — cast fires immediately
// - "corpse": the nearest valid corpse within castRange (#701), else the
//             corpse nearest the next tap while primed; none → no cast
export type TargetKind = "self" | "enemy" | "remote-enemy" | "ground" | "none" | "corpse";

export interface SpellProjectileConfig {
    key: string;
    // Frame within the key's spritesheet to use as the projectile visual.
    frame?: string | number;
    speed: number;
}

// Declarative casting metadata for a spell. The CastingController reads this
// to drive target acquisition, range checks and cast bars centrally, so
// spells never wire their own input events.
export interface SpellDefinition {
    name: string;
    icon_name: string;
    cost: { [key: string]: number };
    cooldown: number;
    targetKind: TargetKind;
    // Max cast/placement distance in px; undefined = unlimited. Named
    // castRange because several spells already use `range` for their AoE
    // scan radius (Whirlwind, Multishot).
    castRange?: number;
    // Wind-up seconds before the effect lands; 0/undefined = instant.
    castTime?: number;
    // Channel seconds; the effect runs for the duration and can be broken.
    channelDuration?: number;
    // Radius of a ground/PBAoE effect, also drawn by the target reticle.
    aoeRadius?: number;
    // When set, the cast launches a homing projectile that applies the
    // effect on impact instead of instantly.
    projectile?: SpellProjectileConfig;
}

export interface SpellOptions {
    scene: Scene;
    x: number;
    y: number;
    key: string;
    // Every spell is created by the Player (see Player's ability map). The spell
    // reads Player-only members, so the owner is modelled as a Player.
    player: Player;
    cost?: { [key: string]: number };
    cooldown?: number;
    name?: string;
    icon_name?: string;
    hotkey: string;
    slot: number;
    // Learned level (from `learnedSpells`); defaults to 1.
    level?: SpellLevel;
    // Registry key (from spellDefDefaults); looks up the level curves.
    spellType?: SpellType;
    loop?: boolean;
    cooldownDelay?: boolean;
    cooldownDelayAll?: boolean;
    // Declarative casting metadata (see SpellDefinition); every spell's
    // defaults declare a targetKind and the CastingController drives the
    // cast flow from it.
    targetKind?: TargetKind;
    castRange?: number;
    castTime?: number;
    channelDuration?: number;
    aoeRadius?: number;
    projectile?: SpellProjectileConfig;
    // Second state of a two-state slot (#739); absent = single-state spell.
    alternate?: SpellAlternateState;
}

interface AdjustValue {
    adjustValue: (amount: number, type?: string, crit?: boolean) => void;
}

export interface EntityWithVector {
    x?: number;
    y?: number;
    range?: number | undefined;
    angle?: number | undefined;
}

export interface Equipment {
    amulet?: LootItem | null;
    body?: LootItem | null;
    helm?: LootItem | null;
    weapon?: LootItem | null;
    [key: string]: LootItem | null | undefined;
}

export interface CharacterData {
    id: string;
    name: string;
    class: keyof typeof PLAYER_CLASSES;
    level: number;
    experience: number;
    base_stats: PlayerStats;
    stats: PlayerStats;
    equipment: Equipment;
    coins: number;
    inventory: LootItem[];
    components: ComponentStack[];
}

// Unused, and deliberately NOT kept in sync with the live game state.
//
// This models a speculative multi-character save (keyed `characters`,
// `selected_character`, `loot` as a record) that nothing references — neither this
// interface nor `CharacterData` above has a single consumer in `src/`. The real
// state shape is `GameState` in `src/store/gameReducer.ts`, which is what
// `store/index.ts`, `saveStorage` and every component import.
//
// So new persisted fields (the Blacksmith's `recipes`, and `components` before it)
// are added there, not here. Retiring this pair is a separate cleanup.
export interface GameState {
    characters: Record<string, CharacterData>;
    selected_character: string | null;
    loot: Record<string, LootItem>;
    coins: number;
    base_stats: PlayerStats;
    stats: PlayerStats;
    equipment: Equipment;
    inventory: LootItem[];
    components: ComponentStack[];
}

// --- Blacksmith crafting ------------------------------------------------------
// A recipe turns a fixed bundle of components plus coins into one specific piece
// of gear. Unlike the Armory — which sells randomly generated items — the
// Blacksmith's output is known in advance: that is the whole point of the shop,
// so `result` carries a hand-authored statline rather than rolling one.
//
// `result.stats` values sit at the TOP of the quality band's pool the armory
// rolls within (fine 25–50, rare 40–80, epic 65–130 — see `getQualityMap` in
// `api/armory/_lib/generateItem.ts`), so a crafted item is the best roll of its
// tier. That premium is what the material cost buys.
//
// All material/coin numbers are placeholder balance values — tune in review.
export interface RecipeResult {
    name: string;
    category: string;
    set: string;
    icon: string;
    quality: string;
    // Coin value of the finished item, used for the sell refund like any gear.
    cost: number;
    stats: Array<{ name: string; value: number }>;
}

export interface Recipe {
    id: string;
    materials: Partial<Record<ComponentType, number>>;
    coins: number;
    result: RecipeResult;
}

export const RECIPES: Recipe[] = [
    {
        id: "scrappers-blade",
        materials: { scrap: 15, bone: 5 },
        coins: 50,
        result: {
            name: "Scrapper's Blade",
            category: ITEM_CATEGORIES.SWORD,
            set: EQUIPMENT_SLOTS.WEAPON,
            icon: "sword_7",
            quality: "fine",
            cost: 80,
            stats: [
                { name: STAT_NAMES.ATTACK_POWER, value: 35 },
                { name: STAT_NAMES.CRITICAL_CHANCE, value: 15 },
            ],
        },
    },
    {
        id: "padded-jerkin",
        materials: { cloth: 12, scrap: 8 },
        coins: 50,
        result: {
            name: "Padded Jerkin",
            category: ITEM_CATEGORIES.ARMOR,
            set: EQUIPMENT_SLOTS.BODY,
            icon: "armor_12",
            quality: "fine",
            cost: 80,
            stats: [
                { name: STAT_NAMES.DEFENCE, value: 30 },
                { name: STAT_NAMES.HEALTH_MAX, value: 20 },
            ],
        },
    },
    {
        id: "bonecap-helm",
        materials: { bone: 18, cloth: 6 },
        coins: 50,
        result: {
            name: "Bonecap Helm",
            category: ITEM_CATEGORIES.HELMET,
            set: EQUIPMENT_SLOTS.HELM,
            icon: "helmet_9",
            quality: "fine",
            cost: 80,
            stats: [
                { name: STAT_NAMES.DEFENCE, value: 25 },
                { name: STAT_NAMES.HEALTH_REGEN_VALUE, value: 25 },
            ],
        },
    },
    {
        id: "ichorbound-amulet",
        materials: { ichor: 10, cloth: 15 },
        coins: 225,
        result: {
            name: "Ichorbound Amulet",
            category: ITEM_CATEGORIES.AMULET,
            set: EQUIPMENT_SLOTS.AMULET,
            icon: "amulet_2",
            quality: "rare",
            cost: 300,
            stats: [
                { name: STAT_NAMES.MAGIC_POWER, value: 45 },
                { name: STAT_NAMES.HEALTH_REGEN_RATE, value: 20 },
                { name: STAT_NAMES.SPEED, value: 15 },
            ],
        },
    },
    {
        id: "marrow-greatsword",
        materials: { bone: 30, scrap: 20 },
        coins: 225,
        result: {
            name: "Marrow Greatsword",
            category: ITEM_CATEGORIES.SWORD,
            set: EQUIPMENT_SLOTS.WEAPON,
            icon: "sword_18",
            quality: "rare",
            cost: 300,
            stats: [
                { name: STAT_NAMES.ATTACK_POWER, value: 50 },
                { name: STAT_NAMES.ATTACK_SPEED, value: 30 },
            ],
        },
    },
    {
        id: "ichor-forged-plate",
        materials: { ichor: 25, cloth: 30, scrap: 20 },
        coins: 1000,
        result: {
            name: "Ichor-Forged Plate",
            category: ITEM_CATEGORIES.ARMOR,
            set: EQUIPMENT_SLOTS.BODY,
            icon: "armor_23",
            quality: "epic",
            cost: 1200,
            stats: [
                { name: STAT_NAMES.DEFENCE, value: 60 },
                { name: STAT_NAMES.HEALTH_MAX, value: 50 },
                { name: STAT_NAMES.HEALTH_REGEN_VALUE, value: 20 },
            ],
        },
    },
    // Monster-part recipes (#634): every part is used by at least one. Quality
    // follows the highest-tier part (fine ≤2, rare 3, epic 4+). Unlearnt until a
    // schematic is found; none are starters.
    {
        id: "spore-cap-hood",
        materials: { "spore-cap": 6, "gnome-cap": 4, cloth: 8 },
        coins: 50,
        result: {
            name: "Spore-Cap Hood",
            category: ITEM_CATEGORIES.HELMET,
            set: EQUIPMENT_SLOTS.HELM,
            icon: "helmet_14",
            quality: "fine",
            cost: 80,
            stats: [
                { name: STAT_NAMES.DEFENCE, value: 25 },
                { name: STAT_NAMES.HEALTH_REGEN_VALUE, value: 25 },
            ],
        },
    },
    {
        id: "tuskbreaker-axe",
        materials: { "boar-tusk": 5, "bandit-sash": 3, scrap: 10 },
        coins: 50,
        result: {
            name: "Tuskbreaker Axe",
            category: ITEM_CATEGORIES.AXE,
            set: EQUIPMENT_SLOTS.WEAPON,
            icon: "axe_5",
            quality: "fine",
            cost: 80,
            stats: [
                { name: STAT_NAMES.ATTACK_POWER, value: 35 },
                { name: STAT_NAMES.CRITICAL_CHANCE, value: 15 },
            ],
        },
    },
    {
        id: "fae-dust-charm",
        materials: { "fairy-dust": 5, "gnome-cap": 3, cloth: 6 },
        coins: 50,
        result: {
            name: "Fae-Dust Charm",
            category: ITEM_CATEGORIES.AMULET,
            set: EQUIPMENT_SLOTS.AMULET,
            icon: "amulet_1",
            quality: "fine",
            cost: 80,
            stats: [
                { name: STAT_NAMES.MAGIC_POWER, value: 30 },
                { name: STAT_NAMES.SPEED, value: 20 },
            ],
        },
    },
    {
        id: "mycelium-mantle",
        materials: { "mycelium-heart": 3, "spore-cap": 6, cloth: 15 },
        coins: 225,
        result: {
            name: "Mycelium Mantle",
            category: ITEM_CATEGORIES.ARMOR,
            set: EQUIPMENT_SLOTS.BODY,
            icon: "armor_5",
            quality: "rare",
            cost: 300,
            stats: [
                { name: STAT_NAMES.DEFENCE, value: 40 },
                { name: STAT_NAMES.HEALTH_MAX, value: 25 },
                { name: STAT_NAMES.HEALTH_REGEN_VALUE, value: 15 },
            ],
        },
    },
    {
        id: "frostfang-blade",
        materials: { "ice-shuriken": 4, "orc-tooth": 4, scrap: 15 },
        coins: 225,
        result: {
            name: "Frostfang Blade",
            category: ITEM_CATEGORIES.SWORD,
            set: EQUIPMENT_SLOTS.WEAPON,
            icon: "sword_12",
            quality: "rare",
            cost: 300,
            stats: [
                { name: STAT_NAMES.ATTACK_POWER, value: 45 },
                { name: STAT_NAMES.ATTACK_SPEED, value: 20 },
                { name: STAT_NAMES.CRITICAL_CHANCE, value: 15 },
            ],
        },
    },
    {
        id: "bog-eye-pendant",
        materials: { "bog-eye": 3, "gel-core": 3, ichor: 8 },
        coins: 225,
        result: {
            name: "Bog-Eye Pendant",
            category: ITEM_CATEGORIES.AMULET,
            set: EQUIPMENT_SLOTS.AMULET,
            icon: "amulet_3",
            quality: "rare",
            cost: 300,
            stats: [
                { name: STAT_NAMES.MAGIC_POWER, value: 50 },
                { name: STAT_NAMES.HEALTH_REGEN_RATE, value: 30 },
            ],
        },
    },
    {
        id: "trollhide-cuirass",
        materials: { "troll-hide": 4, "dino-scale": 3, "orc-tooth": 4, scrap: 20 },
        coins: 1000,
        result: {
            name: "Trollhide Cuirass",
            category: ITEM_CATEGORIES.ARMOR,
            set: EQUIPMENT_SLOTS.BODY,
            icon: "armor_20",
            quality: "epic",
            cost: 1200,
            stats: [
                { name: STAT_NAMES.DEFENCE, value: 60 },
                { name: STAT_NAMES.HEALTH_MAX, value: 50 },
                { name: STAT_NAMES.HEALTH_REGEN_VALUE, value: 20 },
            ],
        },
    },
    {
        id: "hexbone-staff",
        materials: { "rune-shard": 3, "grave-dust": 2, "devil-tail": 3, ichor: 10 },
        coins: 1000,
        result: {
            name: "Hexbone Staff",
            category: ITEM_CATEGORIES.STAFF,
            set: EQUIPMENT_SLOTS.WEAPON,
            icon: "staff_2",
            quality: "epic",
            cost: 1200,
            stats: [
                { name: STAT_NAMES.MAGIC_POWER, value: 70 },
                { name: STAT_NAMES.CRITICAL_CHANCE, value: 30 },
                { name: STAT_NAMES.ATTACK_SPEED, value: 30 },
            ],
        },
    },
];

// Recipes a new character already knows, so the Blacksmith teaches the shop's
// purpose on the first visit rather than opening as an empty room. Everything
// else is learnt from schematics (drops and the Blacksmith's rotating stock).
export const INITIAL_RECIPES = ["scrappers-blade", "padded-jerkin", "bonecap-helm"];

export const recipeById = (id: string): Recipe | undefined => RECIPES.find((r) => r.id === id);

// --- Blacksmith schematic shop (Step 4c) ---------------------------------------
// The Blacksmith sells SCHEMATIC_SHOP_SIZE schematics per wall-clock window, the
// Merchant's stateless hash trick on a 24h cycle. Stock is picked from every
// non-starter recipe and shown filtered to the unlearnt, so buying one (which
// learns it for good) takes it off the shelf with nothing to persist.
export const SCHEMATIC_RESTOCK_MS = 24 * 60 * 60 * 1000;
export const SCHEMATIC_SHOP_SIZE = 3;
// A schematic costs this many times its recipe's craft coins (placeholder balance).
export const SCHEMATIC_PRICE_MULTIPLIER = 5;

export const schematicWindow = (now: number): number => Math.floor(now / SCHEMATIC_RESTOCK_MS);

export const schematicRestockRemaining = (now: number): number =>
    SCHEMATIC_RESTOCK_MS - (now % SCHEMATIC_RESTOCK_MS);

export const schematicPrice = (recipe: Recipe): number => recipe.coins * SCHEMATIC_PRICE_MULTIPLIER;
// A held schematic sells for its recipe's craft coins (a fifth of its price).
export const schematicSellValue = (recipe: Recipe): number => recipe.coins;

// The window's stock: the SCHEMATIC_SHOP_SIZE non-starter recipes whose
// `window:id` hashes lowest — a stable per-window shuffle of the catalog.
export const schematicStock = (window: number): string[] =>
    RECIPES.filter((r) => !INITIAL_RECIPES.includes(r.id))
        .map((r) => ({ id: r.id, rank: fnv1a(`${window}:${r.id}`) }))
        .sort((a, b) => a.rank - b.rank || a.id.localeCompare(b.id))
        .slice(0, SCHEMATIC_SHOP_SIZE)
        .map((r) => r.id);

// --- Special items (Blacksmith Step 4d) ---------------------------------------
// A rare drop the player can slot into one craft to add a bonus stat to the
// finished item. Owned specials persist in the save as `specials` (id → count).
// Consumed only by a successful craft; the bonus is appended to the crafted
// item's stats, or added to an existing stat of the same name, and `cost` is
// added to the crafted item's coin value (so it sells for more). One bonus stat
// per special; a special never changes the crafted item's rarity.
//
// Content is placeholder, not agreed: the names, bonuses and costs are tuning
// values. `bonus.value` is in pool units like a recipe statline (so
// critical_chance 50 reads +5%). Sprites come from the loot/misc pack.
export interface SpecialItem {
    id: string;
    name: string;
    // Sprite under graphics/images/loot/misc/, and the Phaser texture key
    // `special-<id>` the world drop uses.
    icon: string;
    quality: string;
    description: string;
    // Absent on a special that is not a Blacksmith modifier (the Soul Prism):
    // a special with no bonus can't be slotted into a craft.
    bonus?: { name: string; value: number };
    cost: number;
}

// A special with a bonus: the only kind the Blacksmith can slot.
export type SlottableSpecial = SpecialItem & { bonus: { name: string; value: number } };
export const isSlottableSpecial = (special: SpecialItem): special is SlottableSpecial =>
    special.bonus !== undefined;

export const SPECIAL_ITEMS: SpecialItem[] = [
    {
        id: "void-pearl",
        name: "Void Pearl",
        icon: "misc_2",
        quality: "epic",
        description: "A pearl that swallows the light around it.",
        bonus: { name: STAT_NAMES.CRITICAL_CHANCE, value: 50 },
        cost: 20,
    },
    {
        id: "ember-core",
        name: "Ember Core",
        icon: "misc_9",
        quality: "rare",
        description: "Still warm from the heart of a fire elemental.",
        bonus: { name: STAT_NAMES.ATTACK_POWER, value: 20 },
        cost: 12,
    },
    {
        id: "frost-shard",
        name: "Frost Shard",
        icon: "misc_5",
        quality: "rare",
        description: "A splinter of ice that never melts.",
        bonus: { name: STAT_NAMES.DEFENCE, value: 20 },
        cost: 12,
    },
    {
        id: "troll-heart",
        name: "Troll Heart",
        icon: "misc_7",
        quality: "epic",
        description: "It keeps beating long after the troll stopped.",
        bonus: { name: STAT_NAMES.HEALTH_MAX, value: 25 },
        cost: 20,
    },
    // One per biome (#635): in the random special pool like the rest, and its
    // biome's summoner drops it by name (BIOME_SPECIAL_SOURCES).
    {
        id: "elder-spore",
        name: "Elder Spore",
        icon: "misc_4",
        quality: "rare",
        description: "Shaken loose from a fungiant's crown. It hums with slow green life.",
        bonus: { name: STAT_NAMES.HEALTH_REGEN_VALUE, value: 20 },
        cost: 12,
    },
    {
        id: "infernal-brand",
        name: "Infernal Brand",
        icon: "misc_12",
        quality: "epic",
        description: "A devil's branding iron, still glowing. Whatever it marks moves faster.",
        bonus: { name: STAT_NAMES.ATTACK_SPEED, value: 30 },
        cost: 20,
    },
    {
        id: "lich-phylactery",
        name: "Lich Phylactery",
        icon: "misc_10",
        quality: "epic",
        description: "The bonecaller kept something precious in here. It still whispers.",
        bonus: { name: STAT_NAMES.MAGIC_POWER, value: 30 },
        cost: 20,
    },
    // Ascension respec currency (docs/specs/ascension.md). No bonus, so it stays
    // out of the Blacksmith; never a random `special` drop (SPECIAL_DROP_POOL).
    {
        id: "soul-prism",
        name: "Soul Prism",
        icon: "misc_8",
        quality: "legendary",
        description: "Holds the echo of a second path.",
        cost: 50,
    },
];

export const specialById = (id: string): SpecialItem | undefined =>
    SPECIAL_ITEMS.find((s) => s.id === id);

// The biome specials (#635) and the summoner that drops each by name, at
// BIOME_SPECIAL_DROP_RATE, on top of the random 1% `special` entry.
export type BiomeSpecialId = "elder-spore" | "infernal-brand" | "lich-phylactery";
export const BIOME_SPECIAL_SOURCES: Record<BiomeSpecialId, { species: string }> = {
    "elder-spore": { species: "fungiant" },
    "infernal-brand": { species: "devil" },
    "lich-phylactery": { species: "bonecaller" },
};
export const BIOME_SPECIAL_DROP_RATE = 3;

// Drop rates for the `special` loot-table entry, in `Enemy.dropLoot`'s "drops
// per kill x 100" units: the same odds as schematic drops (docs/ROADMAP.md,
// Step 4b) — 1% from a regular mob, one guaranteed from a miniboss.
export const SPECIAL_DROP_RATE = { mob: 1, miniboss: 100 } as const;

// What a random `special` drop picks from: every special but the Soul Prism,
// which drops only from its own miniboss-only `soul-prism` loot entry.
export const SPECIAL_DROP_POOL: SpecialItem[] = SPECIAL_ITEMS.filter((s) => s.id !== "soul-prism");

// Soul Prism drop rate, same units: minibosses only, 0.25%.
export const SOUL_PRISM_DROP_RATE = { miniboss: 0.25 } as const;

// --- Merchant specials ----------------------------------------------------------
// Each restock window, every special in SPECIAL_DROP_POOL independently has a
// MERCHANT_SPECIAL_CHANCE% chance to be on sale (one of each), so a window can
// stock none, one or several. Same stateless hash trick as the Parts stock;
// what was bought is tracked in the session-lived merchant state and forgotten
// when the window rolls over. Placeholder balance values — tune in review.
export const MERCHANT_SPECIAL_CHANCE = 5; // percent, per special per window
export const SPECIAL_BUY_MULTIPLIER = 5;
export const specialBuyPrice = (special: SpecialItem): number =>
    special.cost * SPECIAL_BUY_MULTIPLIER;

// The specials on sale in `window` (ids, in SPECIAL_ITEMS order).
export const merchantSpecialStock = (window: number): string[] =>
    SPECIAL_DROP_POOL.filter(
        (s) => fnv1a(`${window}:special:${s.id}`) % 100 < MERCHANT_SPECIAL_CHANCE
    ).map((s) => s.id);

// --- Spell metadata (Abilities, Stage 1) --------------------------------------
// Every spell the game can build. Defined here as a plain string-literal union
// (not derived from AssignSpell's class map) so this module stays Phaser-free at
// runtime; AssignSpell type-checks its class map against it.
export type SpellType =
    | "Absolution"
    | "AimedShot"
    | "BattleStomp"
    | "BloodFurnace"
    | "Charge"
    | "Consecration"
    | "Doom"
    | "Rewind"
    | "EarthShield"
    | "Enrage"
    | "Entangle"
    | "Enfeeble"
    | "Undertow"
    | "Eruption"
    | "Faith"
    | "Fireball"
    | "Focus"
    | "ForkedBolt"
    | "Frostbolt"
    | "GlassSpire"
    | "GraniteSigil"
    | "Harmony"
    | "Heal"
    | "Immolate"
    | "Invocation"
    | "ManaShield"
    | "Miasma"
    | "Multishot"
    | "Petrify"
    | "PowerInfusion"
    | "RaiseThrall"
    | "RaiseUndead"
    | "Retaliation"
    | "SanguinePact"
    | "RimeAegis"
    | "SecondDawn"
    | "Shatter"
    | "SearingRay"
    | "SiphonSoul"
    | "Smite"
    | "SnareTrap"
    | "SummonBeast"
    | "Veilstep"
    | "Verdict"
    | "Whirlwind";

// Resource cost per resource type; the casting player pays the entry matching
// its own resource. A type alias (not an interface) so it stays assignable to
// SpellOptions' `{ [key: string]: number }` cost.
export type SpellCost = {
    rage: number;
    mana: number;
    energy: number;
};

// Static, Phaser-free spell metadata: the single source of truth for the values
// a spell instance reads at construction, readable by the React UI without
// instantiating a Phaser object.
// A spell's level, raised by reading higher-level scrolls. Max 3.
export type SpellLevel = 1 | 2 | 3;
export const SPELL_LEVELS: readonly SpellLevel[] = [1, 2, 3];

// Spell power multiplier by level: #387's proposed curve (L1 ×1.0, L2 ×1.35,
// L3 ×1.8), balance TBD. The `power` curve of every setValue() spell.
export const SPELL_LEVEL_POWER: Record<SpellLevel, number> = { 1: 1, 2: 1.35, 3: 1.8 };

// Level scaling (#387): a multiplier per level for one aspect of a spell.
export type LevelCurve = Record<SpellLevel, number>;
// Aspect → curve. An aspect without a curve stays at its L1 value; the aspects
// each spell can scale are listed in SPELL_ASPECTS.
export type SpellScaling = Partial<Record<string, LevelCurve>>;

// A two-state ability slot (#739): which of the spell's states the slot is in.
// "primary" is the SPELL_DEFS entry itself and is where every slot starts
// (runtime only, never saved); "alternate" is its `alternate` state.
export type SlotState = "primary" | "alternate";

// The second state of a two-state ability slot (e.g. Summon ⇄ Command): its own
// display name, icon, cost, cooldown and targeting. It lives on the spell's
// SPELL_DEFS entry (not a SpellType of its own, so it has no level, scroll or
// recipe); the spell class supplies its effect (Spell.alternateEffect) and
// raises the signal that switches the slot (Spell.setSlotState).
export interface SpellAlternateState {
    name: string;
    description?: string;
    icon_name: string;
    cost: SpellCost;
    cooldown: number;
    energyCooldown: number;
    targetKind: TargetKind;
    castRange?: number;
    castTime?: number;
    channelDuration?: number;
    aoeRadius?: number;
    projectile?: SpellProjectileConfig;
}

export interface SpellDef {
    // Display name. (The spell instance's own lowercase `name` is its animation /
    // texture key and stays in the spell class.)
    name: string;
    description: string;
    effect: string;
    // The spell's school: any character with this school can learn it
    // (docs/specs/ascension.md). A combo school (e.g. flare = fire × fire) is
    // only had by ascended classes whose pairing gives it (getAscendedSchools).
    school: AnySchool;
    icon_name: string;
    cooldown: number;
    // Energy normally has no recovery; CC and generators explicitly retain it.
    energyCooldown: number;
    cost: SpellCost;
    // Max cast/placement distance in px; undefined = unlimited / not targeted.
    castRange?: number;
    targetKind: TargetKind;
    // Per-aspect level curves (#387). Required: every ability defines how it
    // scales with level (pick from its SPELL_ASPECTS); a test fails if it is empty.
    scaling: SpellScaling;
    // Second state of a two-state slot (#739); absent for single-state spells.
    alternate?: SpellAlternateState;
}

// Description/effect copy is PLACEHOLDER — to be replaced with final copy.
export const SPELL_DEFS: Record<SpellType, SpellDef> = {
    Absolution: {
        name: "Absolution",
        description: "Sacred flame burns away every affliction.",
        effect: "Instantly clears every bane on you and heals you, 25% more for each kind of bane cleared. Burns nearby enemies, with less damage per enemy above 5.",
        school: "holy",
        icon_name: "icon_0038_absolution",
        cooldown: 15,
        energyCooldown: 0,
        cost: { rage: 40, mana: 100, energy: 50 },
        targetKind: "self",
        scaling: { power: SPELL_LEVEL_POWER },
    },
    AimedShot: {
        name: "Piercing Bolt",
        description: "A steadied shot that hits hard.",
        effect: "Wind-up, then fires a homing arrow at an enemy.",
        school: "arcane",
        icon_name: "icon_0029_aimed-shot",
        cooldown: 6,
        energyCooldown: 0,
        cost: { rage: 30, mana: 70, energy: 40 },
        castRange: 300,
        targetKind: "enemy",
        scaling: { power: SPELL_LEVEL_POWER },
    },
    BattleStomp: {
        name: "Rupture",
        description: "Shake the ground underfoot.",
        effect: "Stuns nearby enemies.",
        school: "arcane",
        icon_name: "icon_0027_battle-stomp",
        cooldown: 6,
        energyCooldown: 6,
        cost: { rage: 25, mana: 60, energy: 35 },
        targetKind: "self",
        scaling: { power: SPELL_LEVEL_POWER },
    },
    BloodFurnace: {
        name: "Blood Furnace",
        description: "Burn your own blood for power.",
        effect: "Trades health for mana over time.",
        school: "dark",
        icon_name: "icon_0036_blood-furnace",
        cooldown: 15,
        energyCooldown: 15,
        cost: { rage: 0, mana: 0, energy: 0 },
        targetKind: "self",
        scaling: { manaPerTick: { 1: 1, 2: 1.2, 3: 1.4 } },
    },
    Charge: {
        name: "Charge",
        description: "Close the distance.",
        effect: "Rush a distant enemy, striking and briefly stunning it.",
        school: "arcane",
        icon_name: "icon_0031_charge",
        cooldown: 8,
        energyCooldown: 8,
        cost: { rage: 15, mana: 35, energy: 20 },
        castRange: 200,
        targetKind: "enemy",
        scaling: { power: SPELL_LEVEL_POWER },
    },
    Consecration: {
        name: "Consecration",
        description: "Hallow the ground around you.",
        effect: "Damages enemies and heals you while standing in the area.",
        school: "fire",
        icon_name: "icon_0003_decay",
        cooldown: 30,
        energyCooldown: 0,
        cost: { rage: 40, mana: 100, energy: 50 },
        targetKind: "none",
        scaling: { power: SPELL_LEVEL_POWER },
    },
    Rewind: {
        name: "Rewind",
        description: "Step back before the wounds landed.",
        effect: "Restores health from 4/5/6 seconds ago at L1/L2/L3, plus 0%/25%/50% of max health, never lowering health or exceeding max health. Restores position from the same time and removes all debuffs. For 6 seconds, adds 5%/7.5%/10% of combined base attack and magic power to both powers. Recasting refreshes the buff.",
        school: "time",
        icon_name: "icon_0049_rewind",
        cooldown: 30,
        energyCooldown: 0,
        cost: { rage: 30, mana: 80, energy: 40 },
        targetKind: "self",
        scaling: {
            window: { 1: 1, 2: 1.25, 3: 1.5 },
            maxHealthBonus: { 1: 0, 2: 1, 3: 2 },
            damageBuff: { 1: 1, 2: 1.5, 3: 2 },
        },
    },
    Doom: {
        name: "Doom",
        description: "A death sentence, six seconds away.",
        effect: "Applies a visible bane that deals damage after 6 seconds using base critical chance only. Consumption cancels its damage. Consumption or death while active refunds half the paid Mana cost, once.",
        school: "death",
        icon_name: "icon_0057_doom",
        cooldown: 8,
        energyCooldown: 0,
        cost: { rage: 0, mana: 80, energy: 0 },
        castRange: 300,
        targetKind: "enemy",
        scaling: { power: SPELL_LEVEL_POWER },
    },
    EarthShield: {
        name: "Earth Shield",
        description: "Orbiting stones strike nearby foes.",
        effect: "Deals contact damage with limited charges.",
        school: "earth",
        icon_name: "icon_0008_ki",
        cooldown: 10,
        energyCooldown: 0,
        cost: { rage: 30, mana: 70, energy: 40 },
        targetKind: "self",
        scaling: { power: SPELL_LEVEL_POWER },
    },
    Enrage: {
        name: "Fury",
        description: "Let the fury take over.",
        effect: "Boosts crit, attack power and health regen for a short time.",
        school: "fire",
        icon_name: "icon_0019_fire-wall",
        cooldown: 10,
        energyCooldown: 0,
        cost: { rage: 20, mana: 60, energy: 30 },
        targetKind: "self",
        scaling: {
            critical_chance: SPELL_LEVEL_POWER,
            attack_power: SPELL_LEVEL_POWER,
            health_regen_value: SPELL_LEVEL_POWER,
        },
    },
    Enfeeble: {
        name: "Enfeeble",
        description: "Sap an enemy's strength.",
        effect: "Greatly reduces an enemy's damage for a time.",
        school: "dark",
        icon_name: "icon_0028_enfeeble",
        cooldown: 5,
        energyCooldown: 0,
        cost: { rage: 25, mana: 60, energy: 35 },
        castRange: 250,
        targetKind: "enemy",
        scaling: { duration: SPELL_LEVEL_POWER },
    },
    Faith: {
        name: "Faith",
        description: "Trust in the light.",
        effect: "Heals you periodically for a time.",
        school: "light",
        icon_name: "icon_0026_regen",
        cooldown: 20,
        energyCooldown: 0,
        cost: { rage: 15, mana: 35, energy: 20 },
        targetKind: "self",
        scaling: { power: SPELL_LEVEL_POWER },
    },
    Fireball: {
        name: "Fireball",
        description: "A ball of roaring flame.",
        effect: "Launches a homing fireball at an enemy.",
        school: "fire",
        icon_name: "icon_0017_fire-ball",
        cooldown: 1,
        energyCooldown: 0,
        cost: { rage: 20, mana: 50, energy: 30 },
        castRange: 250,
        targetKind: "enemy",
        scaling: { power: SPELL_LEVEL_POWER },
    },
    Focus: {
        name: "Focus",
        description: "Steady your breathing.",
        effect: "Boosts your combat stats for a short time.",
        school: "arcane",
        icon_name: "icon_0030_focus",
        cooldown: 20,
        energyCooldown: 0,
        cost: { rage: 20, mana: 60, energy: 30 },
        targetKind: "self",
        scaling: { duration: SPELL_LEVEL_POWER, critical_chance: SPELL_LEVEL_POWER },
    },
    ForkedBolt: {
        name: "Forked Bolt",
        description: "A crackling bolt leaps from foe to foe.",
        effect: "Strikes an enemy, then jumps to the nearest unhit enemy within 120 px, losing 20% damage per jump. No damage is lost jumping to or from a slowed enemy. Your minions pass the bolt along without being hurt.",
        school: "lightning",
        icon_name: "icon_0052_forked-bolt",
        cooldown: 3,
        energyCooldown: 0,
        cost: { rage: 35, mana: 85, energy: 45 },
        castRange: 250,
        targetKind: "enemy",
        scaling: { power: SPELL_LEVEL_POWER, jumps: { 1: 1, 2: 1, 3: 1.5 } },
    },
    Frostbolt: {
        name: "Frostbolt",
        description: "A shard of biting ice.",
        effect: "Damages and slows an enemy.",
        school: "frost",
        icon_name: "icon_0012_beam",
        cooldown: 1,
        energyCooldown: 1,
        cost: { rage: 20, mana: 45, energy: 25 },
        castRange: 250,
        targetKind: "enemy",
        scaling: { power: SPELL_LEVEL_POWER },
    },
    Entangle: {
        name: "Entangle",
        description: "Roots burst from the ground and hold a pack in place.",
        effect: "Damages and roots up to 5 enemies in an area, then heals you over time for each one rooted.",
        school: "nature",
        icon_name: "icon_0041_entangle",
        cooldown: 12,
        energyCooldown: 12,
        cost: { rage: 30, mana: 75, energy: 40 },
        castRange: 300,
        targetKind: "ground",
        scaling: { duration: SPELL_LEVEL_POWER, power: SPELL_LEVEL_POWER },
    },
    Undertow: {
        name: "Undertow",
        description: "A scalding tide drags enemies together.",
        effect: "Pulls enemies toward the centre, dealing light magic damage and slowing them. Quenches burns into steam bursts dealing their remaining damage nearby.",
        school: "water",
        icon_name: "icon_0044_undertow",
        cooldown: 12,
        energyCooldown: 12,
        cost: { rage: 35, mana: 85, energy: 45 },
        castRange: 250,
        targetKind: "ground",
        scaling: {
            power: SPELL_LEVEL_POWER,
            duration: SPELL_LEVEL_POWER,
            radius: { 1: 1, 2: 1.15, 3: 1.3 },
        },
    },
    Eruption: {
        name: "Eruption",
        description: "The ground splits and molten rock bursts up.",
        effect: "After a 1.5 second warning, a burst of lava damages every enemy in the area, with less direct damage per enemy above 5. Applies a minor burn for 2 seconds, replacing your existing burn. The direct hit deals 25% more to rooted, stunned or frozen enemies.",
        school: "lava",
        icon_name: "icon_0046_eruption",
        cooldown: 20,
        energyCooldown: 0,
        cost: { rage: 40, mana: 110, energy: 55 },
        castRange: 250,
        targetKind: "ground",
        scaling: { power: SPELL_LEVEL_POWER, burnPerTick: SPELL_LEVEL_POWER },
    },
    GlassSpire: {
        name: "Glass Spire",
        description: "Raise a turret of volcanic glass.",
        effect: "Places one stationary construct that fires a homing shard each second at the nearest enemy in range. Recasting replaces it. Shards deal 20% more damage to rooted enemies.",
        school: "obsidian",
        icon_name: "icon_0055_glass-spire",
        cooldown: 15,
        energyCooldown: 0,
        cost: { rage: 0, mana: 100, energy: 50 },
        castRange: 250,
        targetKind: "ground",
        scaling: { power: SPELL_LEVEL_POWER, lifespan: { 1: 1, 2: 1.25, 3: 1.5 } },
    },
    GraniteSigil: {
        name: "Granite Sigil",
        description: "A glowing rune turns your skin to living rock.",
        effect: "Raises defence, gaining 1% of its starting bonus each time you are hit, grants 20% more shield, and slows you by 15%. Cleansing the slow keeps the boon.",
        school: "fortify",
        icon_name: "icon_0053_granite-sigil",
        cooldown: 20,
        energyCooldown: 0,
        cost: { rage: 25, mana: 70, energy: 35 },
        targetKind: "self",
        scaling: { defence: SPELL_LEVEL_POWER, duration: { 1: 1, 2: 1.25, 3: 1.5 } },
    },
    SecondDawn: {
        name: "Second Dawn",
        description: "The light refuses to let you fall.",
        effect: "Detonates on the next lethal hit or on expiry, healing you for a share of maximum health plus magic power and dealing magic damage nearby. A lethal hit leaves you at 1 HP before healing. Consumed on detonation; refreshes active boons and healing over time. Its 30-second cooldown starts on detonation.",
        school: "divine",
        icon_name: "icon_0037_second-dawn",
        cooldown: 30,
        energyCooldown: 0,
        cost: { rage: 80, mana: 80, energy: 80 },
        targetKind: "self",
        scaling: {
            duration: SPELL_LEVEL_POWER,
            heal_pct: SPELL_LEVEL_POWER,
            power: SPELL_LEVEL_POWER,
        },
    },
    Harmony: {
        name: "Harmony",
        description: "Balance light and shadow with every blow.",
        effect: "For 10 seconds, a share of all damage you deal restores your health, including damage over time. Recasting refreshes the boon.",
        school: "ki",
        icon_name: "icon_0042_harmony",
        cooldown: 24,
        energyCooldown: 0,
        cost: { rage: 0, mana: 0, energy: 35 },
        targetKind: "self",
        scaling: { lifesteal: SPELL_LEVEL_POWER },
    },
    Heal: {
        name: "Heal",
        description: "Mend your wounds.",
        effect: "Wind-up, then restores health.",
        school: "light",
        icon_name: "icon_0015_heal",
        cooldown: 5,
        energyCooldown: 0,
        cost: { rage: 20, mana: 45, energy: 25 },
        targetKind: "self",
        scaling: { power: SPELL_LEVEL_POWER },
    },
    Immolate: {
        name: "Immolate",
        description: "Set one enemy ablaze and let it burn.",
        effect: "A small hit, then a strong burn. If the target dies burning, the burn jumps once to the nearest enemy.",
        school: "flare",
        icon_name: "icon_0043_immolate",
        cooldown: 8,
        energyCooldown: 0,
        cost: { rage: 30, mana: 75, energy: 40 },
        castRange: 250,
        targetKind: "enemy",
        scaling: {
            power: SPELL_LEVEL_POWER,
            burnPerTick: SPELL_LEVEL_POWER,
            duration: { 1: 1, 2: 1.2, 3: 1.4 },
        },
    },
    Invocation: {
        name: "Invocation",
        description: "Call on deep reserves.",
        effect: "Greatly boosts resource regen for a short time.",
        school: "arcane",
        icon_name: "icon_0014_haste",
        cooldown: 60,
        energyCooldown: 60,
        cost: { rage: 0, mana: 0, energy: 0 },
        targetKind: "self",
        scaling: { resource_regen_value: { 1: 1, 2: 1.2, 3: 1.4 } },
    },
    ManaShield: {
        name: "Barrier",
        description: "A barrier woven from mana.",
        effect: "Absorbs incoming damage.",
        school: "arcane",
        icon_name: "icon_0011_freeze",
        cooldown: 10,
        energyCooldown: 0,
        cost: { rage: 30, mana: 70, energy: 40 },
        targetKind: "self",
        scaling: { power: SPELL_LEVEL_POWER },
    },
    Miasma: {
        name: "Miasma",
        description: "A lingering cloud of rot that sickens all who pass through.",
        effect: "Leaves a poison cloud on the ground. Enemies inside are poisoned, and take 20% more from every damage-over-time effect while they stay.",
        school: "poison",
        icon_name: "icon_0056_miasma",
        cooldown: 12,
        energyCooldown: 0,
        cost: { rage: 40, mana: 100, energy: 50 },
        castRange: 300,
        targetKind: "ground",
        scaling: {
            poisonPerTick: SPELL_LEVEL_POWER,
            lifespan: { 1: 1, 2: 1.2, 3: 1.4 },
        },
    },
    Multishot: {
        name: "Volley",
        description: "Loose a volley of arrows.",
        effect: "Fires at several nearby enemies at once.",
        school: "arcane",
        icon_name: "icon_0004_corpse-explode",
        cooldown: 0,
        energyCooldown: 0,
        cost: { rage: 30, mana: 75, energy: 40 },
        targetKind: "none",
        scaling: { power: SPELL_LEVEL_POWER },
    },
    Petrify: {
        name: "Petrify",
        description: "Turn a foe to stone.",
        effect: "Freezes an enemy solid: it cannot move or attack, and damage does not break it.",
        school: "stone",
        icon_name: "icon_0050_petrify",
        cooldown: 20,
        energyCooldown: 20,
        cost: { rage: 20, mana: 50, energy: 30 },
        castRange: 250,
        targetKind: "enemy",
        scaling: { duration: SPELL_LEVEL_POWER },
    },
    PowerInfusion: {
        name: "Power Infusion",
        description: "Radiant power floods your body.",
        effect: "Boosts many of your stats for a time.",
        school: "fire",
        icon_name: "icon_0009_blind",
        cooldown: 30,
        energyCooldown: 30,
        cost: { rage: 40, mana: 100, energy: 50 },
        targetKind: "self",
        scaling: {
            critical_chance: SPELL_LEVEL_POWER,
            attack_power: SPELL_LEVEL_POWER,
            magic_power: SPELL_LEVEL_POWER,
            speed: SPELL_LEVEL_POWER,
            resource_regen_value: SPELL_LEVEL_POWER,
        },
    },
    RaiseThrall: {
        name: "Raise Thrall",
        description: "Raise a frost-bound skeleton to fight for you.",
        effect: "Summons one thrall for 120 s. Enemies near it are slowed and weakened. Recasting replaces it.",
        school: "undead",
        icon_name: "icon_0051_raise-thrall",
        cooldown: 15,
        energyCooldown: 15,
        cost: { rage: 40, mana: 110, energy: 55 },
        targetKind: "none",
        scaling: { power: SPELL_LEVEL_POWER, health: SPELL_LEVEL_POWER },
    },
    SanguinePact: {
        name: "Sanguine Pact",
        description: "Pay in blood for a surge of power.",
        effect: "Costs a share of your current health, never killing you. Boosts attack and magic power, increases healing received by 50%, and steals life from all damage you deal for a time.",
        school: "blood",
        icon_name: "icon_0047_sanguine-pact",
        cooldown: 20,
        energyCooldown: 0,
        cost: { rage: 0, mana: 0, energy: 0 },
        targetKind: "self",
        scaling: { attack_power: SPELL_LEVEL_POWER, magic_power: SPELL_LEVEL_POWER },
    },
    Shatter: {
        name: "Shatter",
        description: "Strike a chilled foe and it splinters.",
        effect: "Bonus damage against slowed or stunned enemies. Consumes all slows.",
        school: "ice",
        icon_name: "icon_0048_shatter",
        cooldown: 1,
        energyCooldown: 0,
        cost: { rage: 25, mana: 60, energy: 35 },
        castRange: 250,
        targetKind: "enemy",
        scaling: { power: SPELL_LEVEL_POWER, shatter_bonus: { 1: 1, 2: 1.2, 3: 1.4 } },
    },
    RaiseUndead: {
        name: "Raise Undead",
        description: "The dead answer the call.",
        effect: "Raises a nearby corpse as an undead minion that fights for you for a short time.",
        school: "dark",
        icon_name: "icon_0035_raise-corpse",
        cooldown: 1,
        energyCooldown: 0,
        cost: { rage: 20, mana: 50, energy: 30 },
        castRange: 200,
        targetKind: "corpse",
        scaling: { stat_share: { 1: 1, 2: 1.2, 3: 1.4 } },
    },
    SearingRay: {
        name: "Searing Ray",
        description: "A channelled lance of arcane fire cuts through a line of foes.",
        effect: "Cast at your selected enemy, or prime and click or tap an enemy. Never automatically chooses a target. Damages enemies along a beam and refreshes every damage-over-time effect it touches. Each active boon at cast start adds 0.5 seconds, up to 1 second. Stuns, explicit interrupts, or your movement end the channel; ordinary hits, roots and slows do not.",
        school: "beam",
        icon_name: "icon_0045_searing-ray",
        cooldown: 10,
        energyCooldown: 0,
        cost: { rage: 40, mana: 100, energy: 50 },
        targetKind: "enemy",
        castRange: 230,
        scaling: { power: SPELL_LEVEL_POWER },
    },
    SiphonSoul: {
        name: "Siphon Soul",
        description: "Drain the life from a foe.",
        effect: "Channels damage into an enemy, healing you.",
        school: "dark",
        icon_name: "icon_0000_death",
        cooldown: 5,
        energyCooldown: 5,
        cost: { rage: 30, mana: 80, energy: 40 },
        castRange: 200,
        targetKind: "enemy",
        scaling: { power: SPELL_LEVEL_POWER },
    },
    Smite: {
        name: "Radiant Strike",
        description: "Holy wrath strikes a foe.",
        effect: "Damages an enemy and heals you.",
        school: "light",
        icon_name: "icon_0007_bolt",
        cooldown: 3,
        energyCooldown: 0,
        cost: { rage: 25, mana: 60, energy: 35 },
        castRange: 300,
        targetKind: "enemy",
        scaling: { power: SPELL_LEVEL_POWER },
    },
    SnareTrap: {
        name: "Snare Trap",
        description: "A hidden jaw of iron.",
        effect: "Places a trap that hits, roots and bleeds an enemy. Bleed scales with attack power and cannot crit.",
        school: "earth",
        icon_name: "icon_0020_shackle",
        cooldown: 7,
        energyCooldown: 7,
        cost: { rage: 20, mana: 45, energy: 25 },
        castRange: 300,
        targetKind: "ground",
        scaling: { duration: SPELL_LEVEL_POWER, damage: SPELL_LEVEL_POWER },
    },
    SummonBeast: {
        name: "Summon Beast",
        description: "A beast that follows and defends you.",
        effect: "Summons a defensive pet. Command focuses your target and briefly strengthens the pet.",
        school: "earth",
        icon_name: "icon_0021_charm",
        cooldown: 30,
        energyCooldown: 0,
        cost: { rage: 30, mana: 75, energy: 40 },
        targetKind: "none",
        alternate: {
            name: "Command",
            description:
                "Command your beast to attack your target, briefly increasing its attack power and attack speed.",
            icon_name: "icon_0034_command-beast",
            cooldown: 5,
            energyCooldown: 5,
            cost: { rage: 10, mana: 20, energy: 15 },
            targetKind: "remote-enemy",
        },
        scaling: {
            duration: { 1: 1, 2: 1.25, 3: 1.5 },
            buff: { 1: 1, 2: 1.3, 3: 1.6 },
            stat_share: { 1: 1, 2: 1.25, 3: 1.5 },
        },
    },
    Retaliation: {
        name: "Retaliation",
        description: "Punish those who strike you.",
        effect: "Reflects part of each hit back at the attacker and takes that much less.",
        school: "fire",
        icon_name: "icon_0032_retaliation",
        cooldown: 20,
        energyCooldown: 0,
        cost: { rage: 25, mana: 70, energy: 35 },
        targetKind: "self",
        scaling: {
            duration: { 1: 1, 2: 1.25, 3: 1.5 },
            reflect: { 1: 1, 2: 1.3, 3: 1.6 },
        },
    },
    RimeAegis: {
        name: "Rime Aegis",
        description: "A ward of holy frost that chills anyone who strikes it.",
        effect: "Adds its own shield for a while. Every enemy that hits you is slowed and attacks half as fast.",
        school: "cryo",
        icon_name: "icon_0039_rime-aegis",
        cooldown: 15,
        energyCooldown: 15,
        cost: { rage: 40, mana: 100, energy: 50 },
        targetKind: "self",
        scaling: { power: SPELL_LEVEL_POWER, slow: { 1: 1, 2: 1.15, 3: 1.3 } },
    },
    Veilstep: {
        name: "Veilstep",
        description: "Step through shadow to strike from behind.",
        effect: "Teleports behind an enemy. Your next weapon hit consumes the target's banes. Each distinct bane adds 10 percentage points of critical chance and multiplies damage by 1.5.",
        school: "shadow",
        icon_name: "icon_0054_veilstep",
        cooldown: 8,
        energyCooldown: 0,
        cost: { rage: 20, mana: 45, energy: 25 },
        castRange: 200,
        targetKind: "enemy",
        scaling: { duration: SPELL_LEVEL_POWER },
    },
    Verdict: {
        name: "Verdict",
        description: "A hammer of judgement falls on one foe.",
        effect: "Wind-up, then heavy damage and a brief stun. Deals 30% more to weakened enemies.",
        school: "smite",
        icon_name: "icon_0040_verdict",
        cooldown: 6,
        energyCooldown: 6,
        cost: { rage: 35, mana: 85, energy: 45 },
        castRange: 300,
        targetKind: "enemy",
        scaling: {
            power: SPELL_LEVEL_POWER,
            duration: { 1: 1, 2: 1.25, 3: 1.5 },
        },
    },
    Whirlwind: {
        name: "Whirlwind",
        description: "Spin into the fray.",
        effect: "Strikes several nearby enemies.",
        school: "arcane",
        icon_name: "icon_0005_coil",
        cooldown: 2,
        energyCooldown: 0,
        cost: { rage: 30, mana: 75, energy: 40 },
        targetKind: "none",
        scaling: { power: SPELL_LEVEL_POWER },
    },
};

// Every spell type, as a runtime array (the union is compile-time only).
export const SPELL_TYPES = Object.keys(SPELL_DEFS) as SpellType[];

// The aspects each spell can level-scale (#387) — the keys its `scaling` may
// use. `power` = setValue() output; `duration` = effect length in seconds; other
// keys are the spell's own numbers (buff/bane stat modifiers by stat name, per-
// tick amounts, trap damage…). Wiring a new aspect = read it via the spell's
// level factor and list it here.
export const SPELL_ASPECTS: Record<SpellType, readonly string[]> = {
    Absolution: ["power"],
    AimedShot: ["power"],
    BattleStomp: ["power"],
    BloodFurnace: ["duration", "hpPerTick", "manaPerTick"],
    Charge: ["power"],
    Consecration: ["power"],
    Doom: ["power"],
    Rewind: ["window", "maxHealthBonus", "damageBuff"],
    EarthShield: ["power"],
    Enrage: [
        "duration",
        "critical_chance",
        "attack_power",
        "health_regen_value",
        "health_regen_rate",
    ],
    Enfeeble: ["duration", "damage"],
    Entangle: ["duration", "power"],
    Undertow: ["power", "duration", "radius"],
    Eruption: ["power", "burnPerTick"],
    Faith: ["power"],
    Fireball: ["power"],
    Focus: ["duration", "critical_chance", "attack_speed"],
    ForkedBolt: ["power", "jumps"],
    Frostbolt: ["power"],
    GlassSpire: ["power", "lifespan"],
    GraniteSigil: ["duration", "defence"],
    SecondDawn: ["duration", "heal_pct", "power"],
    Harmony: ["duration", "lifesteal"],
    Heal: ["power"],
    Immolate: ["power", "duration", "burnPerTick"],
    Invocation: ["duration", "resource_regen_value", "resource_regen_rate"],
    ManaShield: ["power"],
    Miasma: ["lifespan", "poisonPerTick", "duration"],
    Multishot: ["power"],
    Petrify: ["duration"],
    RaiseUndead: ["stat_share"],
    PowerInfusion: [
        "duration",
        "critical_chance",
        "attack_power",
        "magic_power",
        "speed",
        "resource_regen_value",
        "resource_regen_rate",
    ],
    RaiseThrall: ["power", "health"],
    SanguinePact: ["attack_power", "magic_power"],
    Shatter: ["power", "shatter_bonus"],
    SearingRay: ["power", "duration"],
    SiphonSoul: ["power"],
    Smite: ["power"],
    SnareTrap: ["duration", "damage", "lifespan"],
    SummonBeast: ["duration", "buff", "stat_share"],
    Retaliation: ["duration", "reflect"],
    RimeAegis: ["power", "duration", "slow"],
    Veilstep: ["duration", "castRange"],
    Verdict: ["power", "duration"],
    Whirlwind: ["power"],
};

// The construction defaults a spell takes from its def. `cost` is copied so no
// instance shares (or can mutate) the registry's object; `castRange` is only
// set when the def has one, matching the old per-spell defaults exactly.
export const spellDefDefaults = (
    type: SpellType
): Pick<SpellDef, "icon_name" | "cooldown" | "energyCooldown" | "cost" | "targetKind"> & {
    castRange?: number;
    spellType: SpellType;
    alternate?: SpellAlternateState;
} => {
    const { icon_name, cooldown, energyCooldown, cost, targetKind, castRange, alternate } =
        SPELL_DEFS[type];
    return {
        spellType: type,
        icon_name,
        cooldown,
        energyCooldown,
        cost: { ...cost },
        targetKind,
        ...(castRange === undefined ? {} : { castRange }),
        ...(alternate === undefined ? {} : { alternate }),
    };
};

// Shared by runtime and UI; base cooldowns remain the mana/rage values.
export const spellCooldown = (
    def: { cooldown: number; energyCooldown?: number },
    resource: string
): number =>
    resource.toLowerCase() === "energy" ? (def.energyCooldown ?? def.cooldown) : def.cooldown;

// --- Abilities (docs/specs/abilities-ui.md → Data model) ---

// Active and passive loadouts each have this many slots (slot 1–5 = HUD order).
export const ABILITY_SLOTS = 5;

// Scrolls of one spell + level merged at the Arcanum into 1 of the next level (#386).
export const SCROLL_MERGE_COUNT = 3;

// Coins per scroll sold, by scroll level. Placeholder, balance TBD (#544 open
// question 1).
export const SCROLL_SELL_VALUE: Record<SpellLevel, number> = { 1: 10, 2: 30, 3: 90 };

// --- Spell recipes (Arcanum crafting, #580) -----------------------------------
// Trading one found scroll of a spell at the Arcanum learns its recipe; a learnt
// recipe crafts an L1 scroll from components + coins + its one special item
// (mandatory). Dispelling a scroll of a learnt spell returns the recipe's
// components and special, ×3 per level above L1 (the inverse of Merge), for a
// flat coin fee; the recipe's coins are not refunded.
//
// Required: every ability has a recipe (a test fails otherwise). All numbers and
// special picks are placeholder balance values — tune in review.
export interface SpellRecipe {
    materials: Partial<Record<ComponentType, number>>;
    coins: number;
    // SPECIAL_ITEMS id; exactly one is consumed per craft.
    special: string;
}

export const SPELL_RECIPES: Record<SpellType, SpellRecipe> = {
    Absolution: {
        materials: { cloth: 8, scrap: 6, "devil-tail": 2 },
        coins: 60,
        special: "elder-spore",
    },
    AimedShot: { materials: { cloth: 8, bone: 6 }, coins: 25, special: "void-pearl" },
    BattleStomp: { materials: { scrap: 10, bone: 5 }, coins: 25, special: "troll-heart" },
    BloodFurnace: { materials: { bone: 8, ichor: 3 }, coins: 30, special: "ember-core" },
    Charge: { materials: { scrap: 10, bone: 5 }, coins: 25, special: "troll-heart" },
    Consecration: { materials: { cloth: 8, scrap: 4 }, coins: 30, special: "ember-core" },
    Rewind: {
        materials: { cloth: 8, ichor: 6, "rune-shard": 2 },
        coins: 80,
        special: "void-pearl",
    },
    Doom: { materials: { bone: 10, ichor: 6, "grave-dust": 3 }, coins: 80, special: "void-pearl" },
    EarthShield: { materials: { cloth: 6, ichor: 3 }, coins: 30, special: "troll-heart" },
    Enrage: { materials: { scrap: 10, bone: 5 }, coins: 25, special: "ember-core" },
    Enfeeble: { materials: { bone: 8, ichor: 3 }, coins: 25, special: "frost-shard" },
    Faith: { materials: { cloth: 8, scrap: 4 }, coins: 25, special: "troll-heart" },
    Fireball: { materials: { cloth: 6, ichor: 3 }, coins: 25, special: "ember-core" },
    Entangle: {
        materials: { cloth: 8, bone: 4, "mycelium-heart": 2 },
        coins: 60,
        special: "troll-heart",
    },
    Undertow: {
        materials: { cloth: 8, ichor: 6, "gel-core": 2 },
        coins: 70,
        special: "frost-shard",
    },
    Eruption: {
        materials: { scrap: 10, bone: 6, "dino-scale": 2 },
        coins: 70,
        special: "ember-core",
    },
    GlassSpire: {
        materials: { scrap: 10, bone: 6, "dino-scale": 3 },
        coins: 80,
        special: "troll-heart",
    },
    GraniteSigil: {
        materials: { scrap: 10, bone: 6, "troll-hide": 2 },
        coins: 60,
        special: "troll-heart",
    },
    Focus: { materials: { cloth: 8, bone: 6 }, coins: 25, special: "void-pearl" },
    ForkedBolt: {
        materials: { cloth: 6, scrap: 6, "rune-shard": 2 },
        coins: 70,
        special: "void-pearl",
    },
    Frostbolt: { materials: { cloth: 6, ichor: 3 }, coins: 25, special: "frost-shard" },
    SecondDawn: {
        materials: { cloth: 10, ichor: 6, "fairy-dust": 2 },
        coins: 80,
        special: "troll-heart",
    },
    Harmony: {
        materials: { cloth: 8, bone: 6, "bandit-sash": 2 },
        coins: 70,
        special: "void-pearl",
    },
    Heal: { materials: { cloth: 8, scrap: 4 }, coins: 25, special: "troll-heart" },
    Immolate: {
        materials: { cloth: 6, ichor: 6, "devil-tail": 2 },
        coins: 60,
        special: "infernal-brand",
    },
    Invocation: { materials: { cloth: 6, ichor: 4 }, coins: 30, special: "void-pearl" },
    ManaShield: { materials: { cloth: 6, ichor: 3 }, coins: 30, special: "frost-shard" },
    Miasma: {
        materials: { bone: 8, ichor: 6, "bog-eye": 2 },
        coins: 70,
        special: "lich-phylactery",
    },
    Multishot: { materials: { cloth: 8, bone: 6 }, coins: 30, special: "ember-core" },
    Petrify: {
        materials: { scrap: 8, bone: 6, "troll-hide": 2 },
        coins: 60,
        special: "frost-shard",
    },
    PowerInfusion: { materials: { cloth: 8, scrap: 4 }, coins: 30, special: "void-pearl" },
    RaiseThrall: {
        materials: { bone: 12, ichor: 4, "grave-dust": 3 },
        coins: 90,
        special: "void-pearl",
    },
    SanguinePact: {
        materials: { bone: 8, ichor: 6, "devil-tail": 2 },
        coins: 60,
        special: "ember-core",
    },
    Shatter: {
        materials: { cloth: 6, ichor: 4, "ice-shuriken": 2 },
        coins: 60,
        special: "frost-shard",
    },
    SearingRay: {
        materials: { cloth: 8, scrap: 6, "rune-shard": 2 },
        coins: 80,
        special: "ember-core",
    },
    SiphonSoul: { materials: { bone: 8, ichor: 4 }, coins: 30, special: "void-pearl" },
    Smite: { materials: { cloth: 8, scrap: 4 }, coins: 25, special: "ember-core" },
    SnareTrap: { materials: { cloth: 8, bone: 6 }, coins: 25, special: "frost-shard" },
    SummonBeast: { materials: { scrap: 8, bone: 6 }, coins: 30, special: "troll-heart" },
    RaiseUndead: { materials: { bone: 8, scrap: 4 }, coins: 30, special: "lich-phylactery" },
    Retaliation: { materials: { scrap: 10, bone: 8 }, coins: 30, special: "ember-core" },
    RimeAegis: {
        materials: { cloth: 8, ichor: 5, "ice-shuriken": 2 },
        coins: 60,
        special: "frost-shard",
    },
    Veilstep: {
        materials: { cloth: 8, bone: 4, "bandit-sash": 2 },
        coins: 60,
        special: "void-pearl",
    },
    Verdict: {
        materials: { scrap: 10, cloth: 4, "rune-shard": 2 },
        coins: 60,
        special: "void-pearl",
    },
    Whirlwind: { materials: { scrap: 10, bone: 5 }, coins: 30, special: "frost-shard" },
};

// Special-item recipes (Arcanum Craft tab): specials + coins → 1 special. Always
// known (no Trade step). Maintainer-agreed values (docs/specs/ascension.md).
export interface SpecialRecipe {
    // SPECIAL_ITEMS id → count consumed.
    specials: Record<string, number>;
    coins: number;
}

export type SpecialCraftId = "soul-prism";

export const SPECIAL_RECIPES: Record<SpecialCraftId, SpecialRecipe> = {
    "soul-prism": { specials: { "ember-core": 5, "frost-shard": 5, "void-pearl": 5 }, coins: 200 },
};

export const isSpecialCraftId = (id: string): id is SpecialCraftId =>
    Object.prototype.hasOwnProperty.call(SPECIAL_RECIPES, id);

// Flat coin fee to dispel one scroll, any level. Placeholder.
export const SCROLL_DISPEL_COST = 15;

// --- Passives (docs/specs/passives.md → Data model) ---------------------------
// Always-on bonuses for the 5 passive slots. Each passive is its own id with one
// fixed tier (no upgrade line, no merging). Data only for now: stats, augments
// and drops are wired by later stories (F2, F4, F7). Copy and numbers are
// placeholders from the approved catalogue.

// Matches the gear qualities (common · fine · rare · epic · legendary).
export type PassiveTier = "common" | "fine" | "rare" | "epic" | "legendary";
export const PASSIVE_TIERS: readonly PassiveTier[] = [
    "common",
    "fine",
    "rare",
    "epic",
    "legendary",
];

// The stats a passive can raise: the existing player stats plus the passive-only
// pool (duration, effect strength, resource, cooldown, combat extras, CC).
export type PassiveStat =
    | (typeof STAT_NAMES)[keyof typeof STAT_NAMES]
    | "effect_duration"
    | "healing_done"
    | "shield_strength"
    | "resource_regen"
    | "resource_max"
    | "cost_reduction"
    | "cooldown_reduction"
    | "crit_damage"
    | "lifesteal"
    | "damage_reduction"
    | "thorns"
    | "cc_reduction";

// The augment a spell asks for (`hasAugment(id)`, src/lib/augments.ts):
// camelCase of the passive's name. Only epic and legendary passives carry one;
// the ids and their typed params live in ./augments.
export type { AugmentId, EpicAugmentId, LegendaryAugmentId } from "./augments";

// Every passive in the catalogue (27 stat, 12 epic, 48 legendary).
export type PassiveType =
    | "Brawn"
    | "Insight"
    | "Vigor"
    | "Bulwark"
    | "Swiftness"
    | "Precision"
    | "Celerity"
    | "Mending"
    | "Wellspring"
    | "WarriorsGrit"
    | "ScholarsFocus"
    | "Stoneskin"
    | "Fleetfoot"
    | "KeenEye"
    | "Lifeblood"
    | "LingeringArts"
    | "Thrift"
    | "BattleTrance"
    | "ArcaneFlow"
    | "IronWill"
    | "VampiricEdge"
    | "AegisLore"
    | "Sanctity"
    | "Patience"
    | "Spite"
    | "DeepReserves"
    | "Assassin"
    | "Resonance"
    | "Leyline"
    | "Kindling"
    | "InnerBlaze"
    | "Radiance"
    | "Devotion"
    | "DeepChill"
    | "Brittle"
    | "Rootbound"
    | "Stonehide"
    | "Hunger"
    | "GravePact"
    | "Truestrike"
    | "HuntersPatience"
    | "Aftershock"
    | "FaultLine"
    | "Unstoppable"
    | "Momentum"
    | "TunnelVision"
    | "Afterimage"
    | "Surge"
    | "Echo"
    | "Shatterguard"
    | "LayeredWard"
    | "SplitArrows"
    | "Ricochet"
    | "Cyclone"
    | "Lacerate"
    | "HallowedTrail"
    | "SanctifiedGround"
    | "Bloodlust"
    | "Berserk"
    | "Explosive"
    | "TwinFlame"
    | "Overcharge"
    | "SharedPower"
    | "BurningRetort"
    | "Vengeance"
    | "Steadfast"
    | "Zeal"
    | "SwiftPrayer"
    | "Overflow"
    | "ChainOfLight"
    | "Judgement"
    | "GlacialSpike"
    | "FrozenSolid"
    | "Bedrock"
    | "QuakeShell"
    | "Caltrops"
    | "BarbedNet"
    | "PackLeader"
    | "PrimalBond"
    | "CrimsonEngine"
    | "Reclaim"
    | "Contagion"
    | "Withering"
    | "Legion"
    | "GraveBurst"
    | "SoulTether"
    | "Glutton";

interface PassiveDefBase {
    name: string;
    description: string;
    // Whole percent of the total stat (after gear and boons), except
    // `critical_chance`, which is in points as it is today. `cost_reduction` is
    // positive (5 = costs 5% less).
    stats: Partial<Record<PassiveStat, number>>;
    // Card text: the stat lines for a stat passive, the augment for an epic or
    // legendary.
    effect: string;
}

// Common–rare: stat bonuses only, usable by every class.
export interface StatPassiveDef extends PassiveDefBase {
    tier: "common" | "fine" | "rare";
    school?: never;
    ability?: never;
    augment?: never;
}

// Epic: rare-level stats plus a school-wide augment; needs that school.
export interface EpicPassiveDef extends PassiveDefBase {
    tier: "epic";
    school: SchoolType;
    ability?: never;
    augment: EpicAugmentId;
}

// Legendary: a themed stat plus an augment of one named ability; needs that
// ability's school, and is inactive while the ability isn't slotted.
export interface LegendaryPassiveDef extends PassiveDefBase {
    tier: "legendary";
    school?: never;
    ability: SpellType;
    augment: LegendaryAugmentId;
}

export type PassiveDef = StatPassiveDef | EpicPassiveDef | LegendaryPassiveDef;

// Description copy is PLACEHOLDER. The card's icon comes from `passiveIcon`.
export const PASSIVE_DEFS: Record<PassiveType, PassiveDef> = {
    // Common
    Brawn: {
        name: "Brawn",
        tier: "common",
        description: "Raw strength behind every swing.",
        stats: { attack_power: 5 },
        effect: "+5% attack power.",
    },
    Insight: {
        name: "Insight",
        tier: "common",
        description: "A sharper mind for spellwork.",
        stats: { magic_power: 5 },
        effect: "+5% magic power.",
    },
    Vigor: {
        name: "Vigor",
        tier: "common",
        description: "Hardier in body.",
        stats: { health_max: 6 },
        effect: "+6% max health.",
    },
    Bulwark: {
        name: "Bulwark",
        tier: "common",
        description: "Braced against every blow.",
        stats: { defence: 6 },
        effect: "+6% defence.",
    },
    Swiftness: {
        name: "Swiftness",
        tier: "common",
        description: "Lighter on your feet.",
        stats: { speed: 4 },
        effect: "+4% speed.",
    },
    Precision: {
        name: "Precision",
        tier: "common",
        description: "Strikes find the weak spot.",
        stats: { critical_chance: 2 },
        effect: "+2 crit chance.",
    },
    Celerity: {
        name: "Celerity",
        tier: "common",
        description: "Quicker hands.",
        stats: { attack_speed: 4 },
        effect: "+4% attack speed.",
    },
    Mending: {
        name: "Mending",
        tier: "common",
        description: "Wounds close faster.",
        stats: { health_regen_value: 10 },
        effect: "+10% health regen.",
    },
    Wellspring: {
        name: "Wellspring",
        tier: "common",
        description: "Your reserves refill sooner.",
        stats: { resource_regen: 6 },
        effect: "+6% resource regen.",
    },
    // Fine
    WarriorsGrit: {
        name: "Warrior's Grit",
        tier: "fine",
        description: "Hits harder and takes a little more.",
        stats: { attack_power: 8, health_max: 3 },
        effect: "+8% attack power, +3% max health.",
    },
    ScholarsFocus: {
        name: "Scholar's Focus",
        tier: "fine",
        description: "Stronger spells, steadier reserves.",
        stats: { magic_power: 8, resource_regen: 4 },
        effect: "+8% magic power, +4% resource regen.",
    },
    Stoneskin: {
        name: "Stoneskin",
        tier: "fine",
        description: "Hard to hurt, harder to hold.",
        stats: { defence: 8, cc_reduction: 5 },
        effect: "+8% defence, +5% CC reduction.",
    },
    Fleetfoot: {
        name: "Fleetfoot",
        tier: "fine",
        description: "Quick to move, quick to strike.",
        stats: { speed: 6, attack_speed: 3 },
        effect: "+6% speed, +3% attack speed.",
    },
    KeenEye: {
        name: "Keen Eye",
        tier: "fine",
        description: "Crits come more often and land harder.",
        stats: { critical_chance: 3, crit_damage: 10 },
        effect: "+3 crit chance, +10% crit damage.",
    },
    Lifeblood: {
        name: "Lifeblood",
        tier: "fine",
        description: "More health, and it comes back faster.",
        stats: { health_max: 8, health_regen_value: 15 },
        effect: "+8% max health, +15% health regen.",
    },
    LingeringArts: {
        name: "Lingering Arts",
        tier: "fine",
        description: "Your effects last a little longer.",
        stats: { effect_duration: 8, magic_power: 3 },
        effect: "+8% effect duration, +3% magic power.",
    },
    Thrift: {
        name: "Thrift",
        tier: "fine",
        description: "Spend less, hold more.",
        stats: { cost_reduction: 5, resource_max: 3 },
        effect: "−5% resource cost, +3% max resource.",
    },
    // Rare
    BattleTrance: {
        name: "Battle Trance",
        tier: "rare",
        description: "Strike harder and faster.",
        stats: { attack_power: 10, attack_speed: 6 },
        effect: "+10% attack power, +6% attack speed.",
    },
    ArcaneFlow: {
        name: "Arcane Flow",
        tier: "rare",
        description: "Stronger spells, back sooner.",
        stats: { magic_power: 10, cooldown_reduction: 6 },
        effect: "+10% magic power, 6% cooldown reduction.",
    },
    IronWill: {
        name: "Iron Will",
        tier: "rare",
        description: "Shrugs off blows and control alike.",
        stats: { defence: 10, cc_reduction: 15 },
        effect: "+10% defence, +15% CC reduction.",
    },
    VampiricEdge: {
        name: "Vampiric Edge",
        tier: "rare",
        description: "Every hit feeds you.",
        stats: { attack_power: 8, lifesteal: 3 },
        effect: "+8% attack power, 3% lifesteal.",
    },
    AegisLore: {
        name: "Aegis Lore",
        tier: "rare",
        description: "Your shields hold more.",
        stats: { shield_strength: 15, health_max: 8 },
        effect: "+15% shield strength, +8% max health.",
    },
    Sanctity: {
        name: "Sanctity",
        tier: "rare",
        description: "Your healing runs deeper.",
        stats: { healing_done: 15, health_regen_value: 10 },
        effect: "+15% healing done, +10% health regen.",
    },
    Patience: {
        name: "Patience",
        tier: "rare",
        description: "Boons, DoTs and CC you apply last longer.",
        stats: { effect_duration: 15 },
        effect: "+15% effect duration (boons, DoTs and CC you apply).",
    },
    Spite: {
        name: "Spite",
        tier: "rare",
        description: "Attackers pay for every hit.",
        stats: { thorns: 10, damage_reduction: 5 },
        effect: "10% thorns, 5% damage reduction.",
    },
    DeepReserves: {
        name: "Deep Reserves",
        tier: "rare",
        description: "A bigger pool that refills faster.",
        stats: { resource_max: 10, resource_regen: 10 },
        effect: "+10% max resource, +10% resource regen.",
    },
    Assassin: {
        name: "Assassin",
        tier: "rare",
        description: "Crits come often and land hard.",
        stats: { critical_chance: 5, crit_damage: 20 },
        effect: "+5 crit chance, +20% crit damage.",
    },
    // Epic: rare-level stats + a school-wide augment, 2 per base school
    Resonance: {
        name: "Resonance",
        tier: "epic",
        description: "An epic Arcane passive.",
        stats: { attack_power: 8, magic_power: 8 },
        school: "arcane",
        augment: "resonance",
        effect: "Arcane spells cost 15% less.",
    },
    Leyline: {
        name: "Leyline",
        tier: "epic",
        description: "An epic Arcane passive.",
        stats: { attack_speed: 6, speed: 6 },
        school: "arcane",
        augment: "leyline",
        effect: "Casting an arcane spell takes 0.5 s off other arcane cooldowns.",
    },
    Kindling: {
        name: "Kindling",
        tier: "epic",
        description: "An epic Fire passive.",
        stats: { magic_power: 10 },
        school: "fire",
        augment: "kindling",
        effect: "Fire spell hits apply a short burn (2 s). Never replaces a burn: on an already-burning target it does nothing.",
    },
    InnerBlaze: {
        name: "Inner Blaze",
        tier: "epic",
        description: "An epic Fire passive.",
        stats: { attack_power: 8, damage_reduction: 5 },
        school: "fire",
        augment: "innerBlaze",
        effect: "Fire boons last 25% longer; fire damage +10%.",
    },
    Radiance: {
        name: "Radiance",
        tier: "epic",
        description: "An epic Light passive.",
        stats: { healing_done: 15 },
        school: "light",
        augment: "radiance",
        effect: "Overhealing from light spells becomes a shield (max 10% HP).",
    },
    Devotion: {
        name: "Devotion",
        tier: "epic",
        description: "An epic Light passive.",
        stats: { health_max: 10 },
        school: "light",
        augment: "devotion",
        effect: "Casting a light spell grants 3% DR for 3 s (stacks ×3).",
    },
    DeepChill: {
        name: "Deep Chill",
        tier: "epic",
        description: "An epic Frost passive.",
        stats: { magic_power: 10 },
        school: "frost",
        augment: "deepChill",
        effect: "Frost slows are 40% stronger and last 50% longer.",
    },
    Brittle: {
        name: "Brittle",
        tier: "epic",
        description: "An epic Frost passive.",
        stats: { critical_chance: 5 },
        school: "frost",
        augment: "brittle",
        effect: "+15 crit chance against slowed enemies with frost spells.",
    },
    Rootbound: {
        name: "Rootbound",
        tier: "epic",
        description: "An epic Earth passive.",
        stats: { defence: 10 },
        school: "earth",
        augment: "rootbound",
        effect: "Earth roots last 30% longer; earth summons have +20% stats.",
    },
    Stonehide: {
        name: "Stonehide",
        tier: "epic",
        description: "An epic Earth passive.",
        stats: { health_max: 10 },
        school: "earth",
        augment: "stonehide",
        effect: "Casting an earth spell grants a shield worth 5% HP.",
    },
    Hunger: {
        name: "Hunger",
        tier: "epic",
        description: "An epic Dark passive.",
        stats: { lifesteal: 3 },
        school: "dark",
        augment: "hunger",
        effect: "Health costs of dark spells −25%; dark damage heals you for 10% of it.",
    },
    GravePact: {
        name: "Grave Pact",
        tier: "epic",
        description: "An epic Dark passive.",
        stats: { magic_power: 10 },
        school: "dark",
        augment: "gravePact",
        effect: "Dark-raised minions last 25% longer; each kill by you or your minions extends every raised minion's remaining lifespan by 0.25 s.",
    },
    // Legendary: a themed stat + a named-ability augment, 2 per base-school spell
    Truestrike: {
        name: "Truestrike",
        tier: "legendary",
        description: "With Hunter's Patience: fast line-clears that open on fresh packs.",
        stats: { attack_power: 6 },
        ability: "AimedShot",
        augment: "truestrike",
        effect: "The arrow pierces up to 2 more enemies.",
    },
    HuntersPatience: {
        name: "Hunter's Patience",
        tier: "legendary",
        description: "With Truestrike: fast line-clears that open on fresh packs.",
        stats: { critical_chance: 3 },
        ability: "AimedShot",
        augment: "huntersPatience",
        effect: "Wind-up −50%; +50% damage to full-HP enemies.",
    },
    Aftershock: {
        name: "Aftershock",
        tier: "legendary",
        description: "With Fault Line: wide double stun-lock.",
        stats: { defence: 6 },
        ability: "BattleStomp",
        augment: "aftershock",
        effect: "A second stomp 1 s later at 50% damage re-stuns.",
    },
    FaultLine: {
        name: "Fault Line",
        tier: "legendary",
        description: "With Aftershock: wide double stun-lock.",
        stats: { health_max: 6 },
        ability: "BattleStomp",
        augment: "faultLine",
        effect: "Radius +40%, target cap +3.",
    },
    Unstoppable: {
        name: "Unstoppable",
        tier: "legendary",
        description: "With Momentum: chain-charging through packs.",
        stats: { attack_power: 6 },
        ability: "Charge",
        augment: "unstoppable",
        effect: "Passes through enemies, hitting and stunning each one on the path.",
    },
    Momentum: {
        name: "Momentum",
        tier: "legendary",
        description: "With Unstoppable: chain-charging through packs.",
        stats: { speed: 4 },
        ability: "Charge",
        augment: "momentum",
        effect: "A kill within 2 s of a charge resets its cooldown.",
    },
    TunnelVision: {
        name: "Tunnel Vision",
        tier: "legendary",
        description: "With Afterimage: near-permanent Focus.",
        stats: { critical_chance: 3 },
        ability: "Focus",
        augment: "tunnelVision",
        effect: "Crits while Focus is active extend it by 0.5 s (max +3 s).",
    },
    Afterimage: {
        name: "Afterimage",
        tier: "legendary",
        description: "With Tunnel Vision: near-permanent Focus.",
        stats: { attack_speed: 4 },
        ability: "Focus",
        augment: "afterimage",
        effect: "When Focus ends, keep half its bonus for 6 s.",
    },
    Surge: {
        name: "Surge",
        tier: "legendary",
        description: "With Echo: free-casting regen window, cycled often.",
        stats: { magic_power: 6 },
        ability: "Invocation",
        augment: "surge",
        effect: "Invocation becomes an instant cast; its regen runs for the full duration without channelling, so you can cast during it.",
    },
    Echo: {
        name: "Echo",
        tier: "legendary",
        description: "With Surge: free-casting regen window, cycled often.",
        stats: { resource_regen: 4 },
        ability: "Invocation",
        augment: "echo",
        effect: "Each spell cast takes 1 s off Invocation's cooldown.",
    },
    Shatterguard: {
        name: "Shatterguard",
        tier: "legendary",
        description:
            "The shield becomes a bomb you want hit. With Layered Ward: two shields, two blasts.",
        stats: { magic_power: 6 },
        ability: "ManaShield",
        augment: "shatterguard",
        effect: "Absorbs 40% less, but when it breaks it deals 100% of the absorbed damage to nearby enemies.",
    },
    LayeredWard: {
        name: "Layered Ward",
        tier: "legendary",
        description: "With Shatterguard: two shields, two blasts.",
        stats: { health_max: 6 },
        ability: "ManaShield",
        augment: "layeredWard",
        effect: "Holds 2 charges.",
    },
    SplitArrows: {
        name: "Split Arrows",
        tier: "legendary",
        description: "With Ricochet: screen-wide volley.",
        stats: { attack_power: 6 },
        ability: "Multishot",
        augment: "splitArrows",
        effect: "+2 targets.",
    },
    Ricochet: {
        name: "Ricochet",
        tier: "legendary",
        description: "With Split Arrows: screen-wide volley.",
        stats: { attack_speed: 4 },
        ability: "Multishot",
        augment: "ricochet",
        effect: "Each arrow bounces once at 50%.",
    },
    Cyclone: {
        name: "Cyclone",
        tier: "legendary",
        description: "With Lacerate: 3 spins = 3 bleed stacks per cast.",
        stats: { attack_power: 6 },
        ability: "Whirlwind",
        augment: "cyclone",
        effect: "Spins 3 times over 1.5 s. +1 s cooldown.",
    },
    Lacerate: {
        name: "Lacerate",
        tier: "legendary",
        description: "With Cyclone: 3 spins = 3 bleed stacks per cast.",
        stats: { defence: 6 },
        ability: "Whirlwind",
        augment: "lacerate",
        effect: "Each Whirlwind hit applies a bleed stack (up to 5).",
    },
    HallowedTrail: {
        name: "Hallowed Trail",
        tier: "legendary",
        description:
            "Pulls you into melee instead of kiting into a zone. With Sanctified Ground: walking burn aura.",
        stats: { health_max: 6 },
        ability: "Consecration",
        augment: "hallowedTrail",
        effect: "The area follows you, radius −25%.",
    },
    SanctifiedGround: {
        name: "Sanctified Ground",
        tier: "legendary",
        description: "With Hallowed Trail: walking burn aura.",
        stats: { magic_power: 6 },
        ability: "Consecration",
        augment: "sanctifiedGround",
        effect: "Radius +30%; enemies inside burn.",
    },
    Bloodlust: {
        name: "Bloodlust",
        tier: "legendary",
        description: "With Berserk: long, risky frenzy.",
        stats: { attack_power: 6 },
        ability: "Enrage",
        augment: "bloodlust",
        effect: "Kills while active add 1 s (max +5 s).",
    },
    Berserk: {
        name: "Berserk",
        tier: "legendary",
        description: "You play low on purpose. With Bloodlust: long, risky frenzy.",
        stats: { health_max: 6 },
        ability: "Enrage",
        augment: "berserk",
        effect: "Below 40% HP its bonuses are doubled, but it no longer gives HP regen.",
    },
    Explosive: {
        name: "Explosive",
        tier: "legendary",
        description: "With Twin Flame: two exploding fireballs.",
        stats: { magic_power: 6 },
        ability: "Fireball",
        augment: "explosive",
        effect: "Explodes on impact for 60% splash.",
    },
    TwinFlame: {
        name: "Twin Flame",
        tier: "legendary",
        description: "With Explosive: two exploding fireballs.",
        stats: { critical_chance: 3 },
        ability: "Fireball",
        augment: "twinFlame",
        effect: "Fires a second fireball at another enemy for 60%.",
    },
    Overcharge: {
        name: "Overcharge",
        tier: "legendary",
        description:
            "An all-in window to pair with heals or lifesteal. With Shared Power: short burst for the whole army.",
        stats: { magic_power: 6 },
        ability: "PowerInfusion",
        augment: "overcharge",
        effect: "Bonuses +50%, but it drains 3% HP/s while active.",
    },
    SharedPower: {
        name: "Shared Power",
        tier: "legendary",
        description: "With Overcharge: short burst for the whole army.",
        stats: { health_max: 6 },
        ability: "PowerInfusion",
        augment: "sharedPower",
        effect: "Your minions/pet get the same buffs.",
    },
    BurningRetort: {
        name: "Burning Retort",
        tier: "legendary",
        description: "With Vengeance: tank that explodes.",
        stats: { defence: 6 },
        ability: "Retaliation",
        augment: "burningRetort",
        effect: "Reflected damage applies burn.",
    },
    Vengeance: {
        name: "Vengeance",
        tier: "legendary",
        description: "With Burning Retort: tank that explodes.",
        stats: { health_max: 6 },
        ability: "Retaliation",
        augment: "vengeance",
        effect: "Reflected damage is stored and released as a nova when it ends.",
    },
    Steadfast: {
        name: "Steadfast",
        tier: "legendary",
        description: "With Zeal: never-wasted HoT.",
        stats: { health_max: 6 },
        ability: "Faith",
        augment: "steadfast",
        effect: "Each tick also shields for 30% of its heal.",
    },
    Zeal: {
        name: "Zeal",
        tier: "legendary",
        description: "With Steadfast: never-wasted HoT.",
        stats: { magic_power: 6 },
        ability: "Faith",
        augment: "zeal",
        effect: "Ticks at full HP damage the nearest enemy instead.",
    },
    SwiftPrayer: {
        name: "Swift Prayer",
        tier: "legendary",
        description:
            "A reactive emergency heal instead of a pre-cast one. With Overflow: instant heal-nuke.",
        stats: { speed: 4 },
        ability: "Heal",
        augment: "swiftPrayer",
        effect: "No wind-up, −20% healing.",
    },
    Overflow: {
        name: "Overflow",
        tier: "legendary",
        description: "With Swift Prayer: instant heal-nuke.",
        stats: { healing_done: 15 },
        ability: "Heal",
        augment: "overflow",
        effect: "Overhealing pulses as damage to nearby enemies.",
    },
    ChainOfLight: {
        name: "Chain of Light",
        tier: "legendary",
        description: "With Judgement: chained lifesteal.",
        stats: { magic_power: 6 },
        ability: "Smite",
        augment: "chainOfLight",
        effect: "Jumps to 2 more enemies at 70%.",
    },
    Judgement: {
        name: "Judgement",
        tier: "legendary",
        description: "With Chain of Light: chained lifesteal.",
        stats: { health_max: 6 },
        ability: "Smite",
        augment: "judgement",
        effect: "Heal doubled; overheal becomes a shield.",
    },
    GlacialSpike: {
        name: "Glacial Spike",
        tier: "legendary",
        description: "With Frozen Solid: pierce slows, then freezes the line.",
        stats: { magic_power: 6 },
        ability: "Frostbolt",
        augment: "glacialSpike",
        effect: "Pierces.",
    },
    FrozenSolid: {
        name: "Frozen Solid",
        tier: "legendary",
        description: "With Glacial Spike: pierce slows, then freezes the line.",
        stats: { critical_chance: 3 },
        ability: "Frostbolt",
        augment: "frozenSolid",
        effect: "A hit on an already-slowed enemy freezes it for 1 s and consumes the slow, so it can't be chained forever.",
    },
    Bedrock: {
        name: "Bedrock",
        tier: "legendary",
        description: "With Quake Shell: long shield, stun finale.",
        stats: { defence: 6 },
        ability: "EarthShield",
        augment: "bedrock",
        effect: "+4 charges; each charge used gives +1% DR for its duration.",
    },
    QuakeShell: {
        name: "Quake Shell",
        tier: "legendary",
        description: "With Bedrock: long shield, stun finale.",
        stats: { health_max: 6 },
        ability: "EarthShield",
        augment: "quakeShell",
        effect: "The last charge erupts, stunning nearby enemies for 1 s.",
    },
    Caltrops: {
        name: "Caltrops",
        tier: "legendary",
        description: "With Barbed Net: root zones that shred.",
        stats: { attack_power: 6 },
        ability: "SnareTrap",
        augment: "caltrops",
        effect: "Places 2 traps; trap damage and bleed +100%.",
    },
    BarbedNet: {
        name: "Barbed Net",
        tier: "legendary",
        description: "With Caltrops: root zones that shred.",
        stats: { defence: 6 },
        ability: "SnareTrap",
        augment: "barbedNet",
        effect: "The root spreads to enemies within 60 px.",
    },
    PackLeader: {
        name: "Pack Leader",
        tier: "legendary",
        description: "With Primal Bond: tanky pack.",
        stats: { health_max: 6 },
        ability: "SummonBeast",
        augment: "packLeader",
        effect: "2 beasts at 60% stats.",
    },
    PrimalBond: {
        name: "Primal Bond",
        tier: "legendary",
        description: "With Pack Leader: tanky pack.",
        stats: { defence: 6 },
        ability: "SummonBeast",
        augment: "primalBond",
        effect: "Command heals the beast 30% and makes it taunt.",
    },
    CrimsonEngine: {
        name: "Crimson Engine",
        tier: "legendary",
        description: "With Reclaim: safe damage window.",
        stats: { magic_power: 6 },
        ability: "BloodFurnace",
        augment: "crimsonEngine",
        effect: "Spell damage +20% while active.",
    },
    Reclaim: {
        name: "Reclaim",
        tier: "legendary",
        description: "With Crimson Engine: safe damage window.",
        stats: { health_max: 6 },
        ability: "BloodFurnace",
        augment: "reclaim",
        effect: "50% of the health spent heals back over 5 s after it ends.",
    },
    Contagion: {
        name: "Contagion",
        tier: "legendary",
        description: "With Withering: pack-wide rolling debuff.",
        stats: { magic_power: 6 },
        ability: "Enfeeble",
        augment: "contagion",
        effect: "When an Enfeebled enemy dies, Enfeeble jumps to the 2 nearest enemies at full duration; jumps have no limit. Never jumps onto an already-Enfeebled enemy, so it spreads through the pack instead of multiplying.",
    },
    Withering: {
        name: "Withering",
        tier: "legendary",
        description: "With Contagion: pack-wide rolling debuff.",
        stats: { defence: 6 },
        ability: "Enfeeble",
        augment: "withering",
        effect: "Enfeebled enemies take +15% damage.",
    },
    Legion: {
        name: "Legion",
        tier: "legendary",
        description: "A bigger, shorter-lived army. With Grave Burst: swarm that detonates.",
        stats: { magic_power: 6 },
        ability: "RaiseUndead",
        augment: "legion",
        effect: "Each corpse raises 2 minions; minion cap 5 → 8; minion duration −30%.",
    },
    GraveBurst: {
        name: "Grave Burst",
        tier: "legendary",
        description: "With Legion: swarm that detonates.",
        stats: { health_max: 6 },
        ability: "RaiseUndead",
        augment: "graveBurst",
        effect: "Minions explode when they expire.",
    },
    SoulTether: {
        name: "Soul Tether",
        tier: "legendary",
        description: "With Glutton: double drain into a shield.",
        stats: { magic_power: 6 },
        ability: "SiphonSoul",
        augment: "soulTether",
        effect: "Chains to a second enemy at 50%.",
    },
    Glutton: {
        name: "Glutton",
        tier: "legendary",
        description: "With Soul Tether: double drain into a shield.",
        stats: { health_max: 6 },
        ability: "SiphonSoul",
        augment: "glutton",
        effect: "Overheal becomes a shield (max 20% HP).",
    },
};

// Every passive type, as a runtime array (the union is compile-time only).
export const PASSIVE_TYPES = Object.keys(PASSIVE_DEFS) as PassiveType[];

export const isPassiveType = (id: unknown): id is PassiveType =>
    typeof id === "string" && Object.prototype.hasOwnProperty.call(PASSIVE_DEFS, id);

// The art a passive's icon reuses, in a tier frame (docs/specs/passives.md →
// Icons): a stat passive shows its first stat's icon, an epic its school's, a
// legendary its named ability's.
export type PassiveIcon =
    | { kind: "stat"; stat: PassiveStat }
    | { kind: "school"; school: SchoolType }
    | { kind: "ability"; spell: SpellType };

export const passiveIcon = (id: PassiveType): PassiveIcon => {
    const def = PASSIVE_DEFS[id];
    if (def.tier === "epic") return { kind: "school", school: def.school };
    if (def.tier === "legendary") return { kind: "ability", spell: def.ability };
    const [stat] = Object.keys(def.stats) as PassiveStat[];
    return { kind: "stat", stat: stat! };
};

// Coins per passive scroll sold, by tier. Placeholder (spec: 10/20/40/80/200).
export const PASSIVE_SELL_VALUE: Record<PassiveTier, number> = {
    common: 10,
    fine: 20,
    rare: 40,
    epic: 80,
    legendary: 200,
};

// Relative drop weight of each tier on a passive drop, weighted towards common.
// Placeholder; the tier roll (F4) consumes it.
export const PASSIVE_DROP_WEIGHT: Record<PassiveTier, number> = {
    common: 50,
    fine: 28,
    rare: 15,
    epic: 6,
    legendary: 1,
};

// What dispelling one passive scroll returns, by tier: components, plus this
// many random slottable specials (never the Soul Prism). Dispelling costs the
// flat SCROLL_DISPEL_COST, like a spell scroll. Placeholder.
export interface PassiveDispelReturn {
    materials: Partial<Record<ComponentType, number>>;
    specials: number;
}

export const PASSIVE_DISPEL_RETURN: Record<PassiveTier, PassiveDispelReturn> = {
    common: { materials: { cloth: 2 }, specials: 0 },
    fine: { materials: { cloth: 3, bone: 2 }, specials: 0 },
    rare: { materials: { cloth: 4, ichor: 2 }, specials: 0 },
    epic: { materials: { ichor: 4 }, specials: 1 },
    legendary: { materials: { ichor: 6 }, specials: 3 },
};

// Arcanum Attune (#901, docs/specs/passives.md → Legendary chase): 1 epic
// passive scroll + this many specials (any slottable ones, in any mix) + coins
// → 1 random legendary scroll of the epic's school. Placeholder numbers.
export const PASSIVE_ATTUNE_COST = { specials: 3, coins: 150 } as const;
