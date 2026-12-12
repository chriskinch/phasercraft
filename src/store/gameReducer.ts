import { createAction, createReducer, PayloadAction } from "@reduxjs/toolkit";
import mergeWith from "lodash/mergeWith";
import remove from "lodash/remove";
import pull from "lodash/pull";
import isEmpty from "lodash/isEmpty";
import { v4 as uuid } from "uuid";
import type {
    LootItem,
    PlayerStats,
    ResourceStats,
    Equipment as GameEquipment,
    ComponentStack,
    ComponentType,
    Recipe,
    SpecialCraftId,
    SpecialItem,
    SpellLevel,
    PassiveType,
    EnemyType,
} from "@/types/game";
import {
    COMPONENT_DEFS,
    isMonsterPart,
    INITIAL_RECIPES,
    RECIPES,
    schematicPrice,
    schematicSellValue,
    schematicStock,
    componentBuyPrice,
    merchantWindow,
    merchantPartsBase,
    merchantSpecialStock,
    specialBuyPrice,
    recipeById,
    specialById,
    isSlottableSpecial,
    isSpecialCraftId,
    SPECIAL_RECIPES,
    SPECIAL_ITEMS,
    ABILITY_SLOTS,
    SCROLL_SELL_VALUE,
    SCROLL_MERGE_COUNT,
    SCROLL_DISPEL_COST,
    SPELL_LEVELS,
    SPELL_RECIPES,
    SPELL_DEFS,
    SPELL_TYPES,
    PASSIVE_DEFS,
    PASSIVE_TYPES,
    PASSIVE_SELL_VALUE,
    PASSIVE_DISPEL_RETURN,
    PASSIVE_ATTUNE_COST,
    isPassiveType,
} from "@/types/game";
import { CLASS_KITS, STARTING_SPELL, canLearn, isKnownClass, isKnownSpell } from "@/lib/classKits";
import {
    ASCENDED_CLASS_DEFS,
    ASCENDED_SCHOOLS,
    ASCENSION_LEVEL,
    ascendedClassFor,
    isAscendedClass,
    type Ascension,
    type SchoolType,
} from "@/config/classes";
import { appliedStatValue } from "@/lib/statConversion";
import { clampXp, MAX_PLAYER_LEVEL, xpForLevel, xpToReachLevel } from "@/lib/playerLevel";
import { componentTotal, missingMaterials } from "@/lib/materials";
import {
    craftStatus,
    dispelStatus,
    dispelYield,
    specialCraftStatus,
    tradeStatus,
} from "@/lib/spellCraft";
import { colorForQuality } from "@/lib/armoryClient";
import {
    firstOpenPassiveSlot,
    fitPassiveLoadout,
    hasPassiveSchool,
    unlockedPassiveSlots,
} from "@/lib/passiveStatus";
import { attuneOutcome, attuneStatus } from "@/lib/passiveAttune";
import { nextPassivePity } from "@/lib/passiveDrops";
import {
    isBaseSchool,
    isValidOffer,
    migrateSeals,
    nextSealPity,
    sealOffer,
    type SealOffers,
    type SealStock,
} from "@/lib/sealedScrolls";
import {
    afterRestock,
    freshArmoryRestock,
    migrateArmoryRestock,
    restockCost,
    type ArmoryRestockState,
} from "@/lib/armoryRestock";
import { withPassiveStats } from "@/lib/passives";
import { withLevelStats } from "@/lib/levelStats";
import { RESPEC_COST, respecShortfall } from "@/lib/ascensionAltar";
import type { PlayerName } from "@entities/Player/AssignClass";
import type { SpellType } from "@entities/Spells/AssignSpell";
import type { BiomeId } from "@/scenes/biomes/biomes";
import type { ActiveBane, ActiveBoon, ActiveStack } from "@entities/UI/baneDefs";
import { isBestiaryId, migrateBestiary } from "@/lib/bestiary";
import type { Bestiary } from "@/lib/bestiary";

// Where the player has asked to travel. The React overlay writes it, the active
// Phaser scene reads it and clears it — the store is the only bridge between the
// two halves of the app. Temporary shape: the dedicated portal travel screen
// will replace the biome picker that sets it.
export type TravelDestination = BiomeId | "town";

// A God-mode request to spawn one creature beside the player (#623). Same bridge
// as `travelRequest`: the Settings debug picker writes it, the biome scene
// spawns it and clears it. Transient — reset on load.
export interface DebugSpawnRequest {
    id: EnemyType;
    miniboss: boolean;
}

interface Level {
    xpRemaining: number;
    toNextLevel: number;
    currentLevel: number;
}

// Ephemeral Merchant shop stock. Never persisted meaningfully (reset in loadGame,
// like travelRequest) — "forgotten on reset". Two halves:
//  - Parts: a random base roll seeded by the wall-clock window (see
//    merchantPartsBase). `partsDelta` layers the run's net sells (+) and buys (-)
//    on top of that base; when the window rolls over it is wiped, so the sold and
//    bought counts are forgotten and stock returns to the fresh roll. Selling can
//    push a type's stock above MERCHANT_MAX_STOCK.
//  - Specials: merchantSpecialStock(partsWindow) is the window's random roll;
//    `specialsBought` lists the ones bought this window (wiped on rollover).
//  - Gear: `gearStock` is exactly the gear the player has sold this session. It is
//    NOT tied to the restock window — it lasts until the game is closed or reset.
export type MerchantMode = "buy" | "sell";

export interface MerchantState {
    // Which side of the shop is showing. Ephemeral UI state, but lives here because
    // the Buy/Sell toggle renders in the shared overlay header while the shop
    // contents render in the Merchant panel — Redux is the bridge between them.
    mode: MerchantMode;
    partsWindow: number;
    partsDelta: Partial<Record<ComponentType, number>>;
    specialsBought: string[];
    gearStock: LootItem[];
}

const freshMerchant = (): MerchantState => ({
    mode: "buy",
    partsWindow: merchantWindow(Date.now()),
    partsDelta: {},
    specialsBought: [],
    gearStock: [],
});

// The Arcanum's header tabs (#582; Attune #901; Unseal #1062). Room for a later
// "fuse" tab (#583).
export const ARCANUM_TABS = ["merge", "craft", "attune", "unseal"] as const;
export type ArcanumTab = (typeof ARCANUM_TABS)[number];

export interface GameState {
    character: PlayerName | null;
    // The base class's ascension (docs/specs/ascension.md), null until the
    // character ascends. Persisted; `character` stays the base class.
    ascension: Ascension | null;
    showHUD: boolean;
    showUi: boolean;
    menu: string | undefined;
    previousMenu: string | undefined;
    base_stats: PlayerStats;
    stats: PlayerStats;
    level: Level;
    loot: LootItem[];
    filters: string[];
    inventory: LootItem[];
    components: ComponentStack[];
    // Ids of the Blacksmith recipes the player knows. Persisted: a learnt recipe
    // is permanent progress. Seeded with INITIAL_RECIPES; the rest are learnt
    // from schematics.
    recipes: string[];
    // Special items the player owns (Blacksmith Step 4d), id → count. Persisted.
    // A special at 0 is removed rather than kept as a zero entry.
    specials: Record<string, number>;
    // Schematics the player holds, recipe id → count. Persisted. Learnt from the
    // inventory or the Blacksmith (learnSchematic), sold in town. A 0 count is
    // removed, like `specials`.
    schematics: Record<string, number>;
    equipment: GameEquipment;
    coins: number;
    selected: LootItem | null;
    saveSlot: string | null;
    xp: number;
    currentArea: string;
    travelRequest: TravelDestination | null;
    // The second class picked at the Altar of Ascension (docs/specs/ascension.md,
    // step 6). Like travelRequest: the React picker writes it, TownScene reads
    // and clears it and starts the trial. Not an ascension — that waits for a win.
    trialRequest: PlayerName | null;
    debugSpawnRequest: DebugSpawnRequest | null;
    playerPosition: { x: number; y: number };
    // Minimap fog of war per biome: base64 bitset of revealed chunks
    // (src/lib/exploredMap.ts). Persisted; a new game starts with none.
    explored: Partial<Record<BiomeId, string>>;
    merchant: MerchantState;
    // Armory restocks paid for in the current price period. Persisted, so a
    // reload doesn't reset the escalating cost (src/lib/armoryRestock.ts).
    armoryRestock: ArmoryRestockState;
    // Which Arcanum tab is showing. Ephemeral UI state (reset on load), in the
    // store for the same reason as `merchant.mode`: the tabs render in the header.
    arcanumTab: ArcanumTab;
    // Abilities (docs/specs/abilities-ui.md → Data model). All persisted.
    // Spells the player has learned, at their current level.
    learnedSpells: Partial<Record<SpellType, SpellLevel>>;
    // Unread scroll items, spell → level → count. A 0 count is removed (like
    // `specials`), and so is a spell with no scrolls left.
    scrolls: Partial<Record<SpellType, Partial<Record<SpellLevel, number>>>>;
    // Active slots, length ABILITY_SLOTS; index = HUD order. null = empty slot.
    abilityLoadout: (SpellType | null)[];
    // Passive slots, length ABILITY_SLOTS; null = empty slot. Only learned
    // passives, each at most once, and only in slots unlocked at the player's
    // level (docs/specs/passives.md).
    passiveLoadout: (PassiveType | null)[];
    // Passives the player has learned. No levels: the tier lives on the def.
    learnedPassives: PassiveType[];
    // Unread passive scrolls, passive → count. A 0 count is removed.
    passiveScrolls: Partial<Record<PassiveType, number>>;
    // Legendary bad-luck protection (#900): passive drops rolled since the last
    // legendary one. Each adds PASSIVE_PITY_STEP to the legendary weight. Never
    // shown; a non-negative integer, 0 for a new character.
    passivePity: number;
    // Unread sealed scrolls, school → count (docs/specs/scroll-discovery.md).
    sealedScrolls: SealStock;
    // The saved unseal offer per held seal school: rolled once when
    // first opened, kept until a spell is picked (no rerolls).
    sealOffers: SealOffers;
    // Seals rolled in a row of schools the player can't learn (nextSealPity).
    // Never shown; a non-negative integer, 0 for a new character.
    sealPity: number;
    // Spells whose Arcanum recipe the player has learnt by trading a scroll
    // (#580). Persisted; a new character knows none.
    spellRecipes: SpellType[];
    // Read-only mirror of the player's active banes for the HUD (#624). The
    // effects themselves live Phaser-side (PlayerBanes); transient, reset on load.
    playerBanes: ActiveBane[];
    // Read-only mirror of the player's active boons (their spell icons) for the
    // HUD (#639). The effects live Phaser-side (Boons); transient, reset on load.
    playerBoons: ActiveBoon[];
    // Read-only mirror of the player's live stacking passive buffs (Devotion)
    // for the HUD icon badge. Phaser-side DamageReductionStacks owns them;
    // transient, reset on load.
    playerStacks: ActiveStack[];
    // Kills and picked-up drops per species and per miniboss (#636). Persisted.
    bestiary: Bestiary;
}

export type ScrollStock = GameState["scrolls"];

type AbilitySlices = Pick<
    GameState,
    | "learnedSpells"
    | "scrolls"
    | "abilityLoadout"
    | "passiveLoadout"
    | "spellRecipes"
    | "learnedPassives"
    | "passiveScrolls"
    | "passivePity"
    | "sealedScrolls"
    | "sealOffers"
    | "sealPity"
>;

const emptySlots = (): null[] => Array.from({ length: ABILITY_SLOTS }, () => null);

// The abilities a character starts with: its class's STARTING_SPELL learned at
// L1 in the first slot, remaining slots empty. Used for new characters and to
// migrate saves written before abilities were stored.
export const seedAbilities = (character: PlayerName | null): AbilitySlices => {
    const learnedSpells: GameState["learnedSpells"] = {};
    const abilityLoadout: (SpellType | null)[] = emptySlots();
    if (isKnownClass(character)) {
        const spell = STARTING_SPELL[character];
        learnedSpells[spell] = 1;
        abilityLoadout[0] = spell;
    }
    return {
        learnedSpells,
        scrolls: {},
        abilityLoadout,
        passiveLoadout: emptySlots(),
        spellRecipes: [],
        learnedPassives: [],
        passiveScrolls: {},
        passivePity: 0,
        sealedScrolls: {},
        sealOffers: {},
        sealPity: 0,
    };
};

// God-mode starter scrolls for the current class, one of each reading state:
// 3× the starting spell L1 (already known → merge hint), its L2 (upgrade), the
// next kit spell L3 (learn straight at max) and 2× the first off-class base-school spell (off-class hint;
// ascended-school spells are never the example, they get their own L1 grant).
// Also one L1 scroll per implemented ascended-school spell, and per scroll-only
// spell (base school, in no class kit), for every class. An existing entry from
// the grants above is never overwritten. Finally an L1 scroll of every kit spell
// the class doesn't start with, so the full kit can be read back in.
export const starterScrolls = (character: PlayerName | null): GameState["scrolls"] => {
    if (!isKnownClass(character)) return {};
    const first = STARTING_SPELL[character];
    const second = CLASS_KITS[character].find((s) => s !== first);
    // A new game: not ascended yet.
    const isAscended = (s: SpellType) =>
        ASCENDED_SCHOOLS.some((school) => school === SPELL_DEFS[s].school);
    const offClass = SPELL_TYPES.find((s) => !isAscended(s) && !canLearn(character, null, s));
    const scrolls: GameState["scrolls"] = {};
    scrolls[first] = { 1: 3, 2: 1 };
    if (second) scrolls[second] = { 3: 1 };
    if (offClass) scrolls[offClass] = { 1: 2 };
    const inAnyKit = new Set<SpellType>(Object.values(CLASS_KITS).flat());
    for (const spell of SPELL_TYPES) {
        if (isAscended(spell)) scrolls[spell] = { 1: 1 };
        else if (!inAnyKit.has(spell)) scrolls[spell] ??= { 1: 1 };
    }
    for (const spell of CLASS_KITS[character]) {
        if (spell !== STARTING_SPELL[character]) scrolls[spell] = { 1: 1, ...scrolls[spell] };
    }
    return scrolls;
};

const takeSchematic = (schematics: Record<string, number>, id: string) => {
    const next = (schematics[id] ?? 0) - 1;
    if (next <= 0) delete schematics[id];
    else schematics[id] = next;
};

// Keep only known recipe ids with a positive integer count.
const migrateSchematics = (value: unknown): Record<string, number> => {
    if (!isRecord(value)) return {};
    return Object.fromEntries(
        Object.entries(value).filter(
            ([id, n]) => !!recipeById(id) && Number.isInteger(n) && (n as number) > 0
        )
    ) as Record<string, number>;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === "object" && value !== null && !Array.isArray(value);

const isSpellLevel = (value: unknown): value is SpellLevel =>
    SPELL_LEVELS.includes(value as SpellLevel);

// Normalise the abilities slices of a loaded save. A field the save doesn't
// carry falls back to the character's seed; unknown spell ids, bad levels and
// non-positive counts are dropped; loadouts are forced to ABILITY_SLOTS length
// and only hold learned, non-dormant spells, each at most once. Never throws.
export const migrateAbilities = (
    character: PlayerName | null,
    ascension: Ascension | null,
    loaded: Record<string, unknown>
): AbilitySlices => {
    const seed = seedAbilities(character);

    const learnedSpells: GameState["learnedSpells"] = {};
    if (isRecord(loaded.learnedSpells)) {
        for (const [spell, level] of Object.entries(loaded.learnedSpells)) {
            if (isKnownSpell(spell) && isSpellLevel(level)) learnedSpells[spell] = level;
        }
    } else {
        Object.assign(learnedSpells, seed.learnedSpells);
    }

    const scrolls: ScrollStock = {};
    if (isRecord(loaded.scrolls)) {
        for (const [spell, byLevel] of Object.entries(loaded.scrolls)) {
            if (!isKnownSpell(spell) || !isRecord(byLevel)) continue;
            const kept: Partial<Record<SpellLevel, number>> = {};
            for (const level of SPELL_LEVELS) {
                const count = byLevel[level];
                if (typeof count === "number" && Number.isInteger(count) && count > 0) {
                    kept[level] = count;
                }
            }
            if (Object.keys(kept).length > 0) scrolls[spell] = kept;
        }
    }

    const source: unknown[] = Array.isArray(loaded.abilityLoadout)
        ? loaded.abilityLoadout
        : seed.abilityLoadout;
    const abilityLoadout: (SpellType | null)[] = emptySlots();
    source.slice(0, ABILITY_SLOTS).forEach((spell, i) => {
        if (
            isKnownSpell(spell) &&
            learnedSpells[spell] &&
            canLearn(character, ascension, spell) &&
            !abilityLoadout.includes(spell)
        ) {
            abilityLoadout[i] = spell;
        }
    });

    // Saves written before spell recipes (#580) know none; unknown ids and
    // duplicates are dropped.
    const spellRecipes: SpellType[] = [];
    if (Array.isArray(loaded.spellRecipes)) {
        for (const spell of loaded.spellRecipes) {
            if (isKnownSpell(spell) && !spellRecipes.includes(spell)) spellRecipes.push(spell);
        }
    }

    return {
        learnedSpells,
        scrolls,
        abilityLoadout,
        spellRecipes,
        ...migratePassives(loaded),
        // Saves written before sealed scrolls hold none.
        ...migrateSeals(loaded),
    };
};

// Saves written before bad-luck protection (#900) start at 0, as does a
// non-numeric, non-finite or negative count; a fractional one is floored.
const migratePassivePity = (value: unknown): number =>
    typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;

type PassiveSlices = Pick<
    GameState,
    "learnedPassives" | "passiveScrolls" | "passiveLoadout" | "passivePity"
>;

// Normalise the passive slices of a loaded save. Saves written before passives
// load empty (and pity 0); unknown ids, duplicates and non-positive counts are dropped; the
// loadout is forced to ABILITY_SLOTS length and holds only learned passives,
// each at most once. An off-school passive stays slotted: it is shown inactive,
// not unslotted (docs/specs/passives.md → Rules). Passives in slots still locked
// at the save's level (saves from when all 5 were open) move, in order, into the
// lowest unlocked slots; any that don't fit are unslotted but stay learned
// (fitPassiveLoadout). Never throws.
export const migratePassives = (loaded: Record<string, unknown>): PassiveSlices => {
    const learnedPassives: PassiveType[] = [];
    if (Array.isArray(loaded.learnedPassives)) {
        for (const id of loaded.learnedPassives) {
            if (isPassiveType(id) && !learnedPassives.includes(id)) learnedPassives.push(id);
        }
    }

    const passiveScrolls: GameState["passiveScrolls"] = {};
    if (isRecord(loaded.passiveScrolls)) {
        for (const [id, count] of Object.entries(loaded.passiveScrolls)) {
            if (isPassiveType(id) && Number.isInteger(count) && (count as number) > 0) {
                passiveScrolls[id] = count as number;
            }
        }
    }

    const passiveLoadout: (PassiveType | null)[] = emptySlots();
    if (Array.isArray(loaded.passiveLoadout)) {
        (loaded.passiveLoadout as unknown[]).slice(0, ABILITY_SLOTS).forEach((id, i) => {
            if (isPassiveType(id) && learnedPassives.includes(id) && !passiveLoadout.includes(id)) {
                passiveLoadout[i] = id;
            }
        });
    }
    const level = isRecord(loaded.level) ? Number(loaded.level.currentLevel) : NaN;

    return {
        learnedPassives,
        passiveScrolls,
        passiveLoadout: fitPassiveLoadout(passiveLoadout, Number.isFinite(level) ? level : 1),
        passivePity: migratePassivePity(loaded.passivePity),
    };
};

// Normalise a loaded save's `ascension`. Saves written before ascension carry
// none; a missing or malformed field, unknown strings, or a class that doesn't
// match base × second all load as not ascended. Never throws.
export const migrateAscension = (
    character: PlayerName | null,
    loaded: unknown
): Ascension | null => {
    if (!isKnownClass(character) || !isRecord(loaded)) return null;
    const { class: ascended, second } = loaded;
    if (!isAscendedClass(ascended) || !isKnownClass(second)) return null;
    if (ascendedClassFor(character, second) !== ascended) return null;
    return { class: ascended, second };
};

// After any ascension change: a slotted spell whose school the character no
// longer has goes dormant — it stays in learnedSpells but leaves the loadout.
const unslotDormant = (state: GameState): void => {
    state.abilityLoadout = state.abilityLoadout.map((spell) =>
        spell && canLearn(state.character, state.ascension, spell) ? spell : null
    );
};

// Ascended resource and auto-attack range replace the base class's values,
// including stale inherited ranges in old saves. Unseeded stats stay empty;
// the Player seeds them with the ascended values.
const syncAscendedStats = (state: GameState): void => {
    if (!state.ascension) return;
    const definition = ASCENDED_CLASS_DEFS[state.ascension.class];
    const fixed = { resource_type: definition.resource, range: definition.autoAttack.range };
    // Replaced rather than mutated: on load these are the save's own objects.
    // A partial save may carry neither.
    if (!isEmpty(state.base_stats)) state.base_stats = { ...state.base_stats, ...fixed };
    if (!isEmpty(state.stats)) state.stats = { ...state.stats, ...fixed };
};

// Set the second class and re-derive what follows from it: the ascended
// resource, auto-attack range and dormant-spell unslotting. Shared by ascend and respec.
const setAscension = (state: GameState, character: PlayerName, second: PlayerName): void => {
    state.ascension = { class: ascendedClassFor(character, second), second };
    syncAscendedStats(state);
    unslotDormant(state);
};

// Lock in `second` (docs/specs/ascension.md). Refused without a character, when
// already ascended, or — unless `ignoreLevel` (god mode) — below ASCENSION_LEVEL.
const applyAscend = (state: GameState, second: PlayerName, ignoreLevel: boolean): void => {
    if (!isKnownClass(state.character) || !isKnownClass(second)) return;
    if (state.ascension) return;
    if (!ignoreLevel && state.level.currentLevel < ASCENSION_LEVEL) return;
    setAscension(state, state.character, second);
};

// Respec to a new `second` (docs/specs/ascension.md, step 7b): RESPEC_COST paid
// at the altar, applied instantly. All-or-nothing: refused when not ascended,
// for the current second class, outside town, or when short on either cost.
const applyRespec = (state: GameState, second: PlayerName): void => {
    if (!isKnownClass(state.character) || !isKnownClass(second)) return;
    if (!state.ascension || state.ascension.second === second) return;
    if (state.currentArea !== "town") return;
    if (respecShortfall(state).length > 0) return;
    state.coins -= RESPEC_COST.coins;
    state.specials[RESPEC_COST.special]! -= RESPEC_COST.specials;
    if (state.specials[RESPEC_COST.special]! <= 0) delete state.specials[RESPEC_COST.special];
    setAscension(state, state.character, second);
};

const initState: GameState = {
    character: null,
    ascension: null,
    showHUD: false,
    showUi: false,
    menu: "save",
    previousMenu: undefined,
    base_stats: {} as PlayerStats,
    stats: {} as PlayerStats,
    level: {
        xpRemaining: 0,
        toNextLevel: 0,
        currentLevel: 1,
    },
    loot: [],
    filters: [],
    inventory: [],
    components: [],
    recipes: [...INITIAL_RECIPES],
    specials: {},
    schematics: {},
    equipment: {
        amulet: null,
        body: null,
        helm: null,
        weapon: null,
    },
    coins: 999,
    selected: null,
    saveSlot: null,
    xp: 0,
    currentArea: "town",
    travelRequest: null,
    trialRequest: null,
    debugSpawnRequest: null,
    playerPosition: { x: 400, y: 300 },
    explored: {},
    merchant: freshMerchant(),
    armoryRestock: freshArmoryRestock(),
    arcanumTab: "merge",
    playerBanes: [],
    playerBoons: [],
    playerStacks: [],
    bestiary: {},
    ...seedAbilities(null),
};

export const addCoins = createAction("ADD_COIN", (value: number) => ({
    payload: { value },
}));

export const setCoins = createAction("SET_COINS", (value: number) => ({
    payload: { value },
}));

// The starter kit a new game gets when the Starter items setting is on: a
// testing aid for shop/craft flows. Replaces the purse, parts, specials and
// schematics.
export const STARTER_ITEMS = {
    coins: 10000,
    componentsEach: 100,
    specialsEach: 10,
    schematics: 10,
} as const;

// The starter schematics: one each of the first STARTER_ITEMS.schematics
// recipes a new character does not know.
export const starterSchematics = (): Record<string, number> =>
    Object.fromEntries(
        RECIPES.filter((r) => !INITIAL_RECIPES.includes(r.id))
            .slice(0, STARTER_ITEMS.schematics)
            .map((r) => [r.id, 1])
    );

export const grantStarterItems = createAction("GRANT_STARTER_ITEMS");

export const addComponent = createAction("ADD_COMPONENT", (type: ComponentType) => ({
    payload: { type },
}));

export const buyComponent = createAction("BUY_COMPONENT", (type: ComponentType) => ({
    payload: { type },
}));

// The Merchant UI dispatches this on open and whenever its countdown crosses a
// window boundary, passing the current wall-clock window. The reducer rolls the
// parts stock over — wiping the run's sold/bought counts — only when the window
// actually changes, so it is safe to call every tick.
export const refreshMerchant = createAction("REFRESH_MERCHANT", (window: number) => ({
    payload: { window },
}));

// Buy one special from the Merchant's stock for the current window.
export const buySpecial = createAction("BUY_SPECIAL", (id: string) => ({
    payload: { id },
}));

// Buy back a piece of gear the player previously sold to the Merchant.
export const buyGear = createAction("BUY_GEAR", (loot: LootItem) => ({
    payload: { loot },
}));

// Switch the Arcanum's header tab.
export const setArcanumTab = createAction("SET_ARCANUM_TAB", (tab: ArcanumTab) => ({
    payload: { tab },
}));

// Switch the Merchant between its Buy and Sell sides (the header toggle).
export const setMerchantMode = createAction("SET_MERCHANT_MODE", (mode: MerchantMode) => ({
    payload: { mode },
}));

export const sellComponent = createAction("SELL_COMPONENT", (stackId: string, count: number) => ({
    payload: { stackId, count },
}));

// `specialId` optionally slots one owned special item into the craft.
export const craftItem = createAction("CRAFT_ITEM", (recipeId: string, specialId?: string) => ({
    payload: { recipeId, specialId },
}));

// Buys a schematic from the Blacksmith's stock for `window` (Step 4c): learns it.
export const buySchematic = createAction("BUY_SCHEMATIC", (id: string, window: number) => ({
    payload: { id, window },
}));

// Learns the recipe of a held schematic, consuming it. Any time; refused if
// already known.
export const learnSchematic = createAction("LEARN_SCHEMATIC", (id: string) => ({
    payload: { id },
}));

// Picks up a dropped schematic into the inventory (unknown ids ignored).
export const addSchematic = createAction("ADD_SCHEMATIC", (id: string) => ({
    payload: { id },
}));

// Sells one held schematic for schematicSellValue. Town only.
export const sellSchematic = createAction("SELL_SCHEMATIC", (id: string) => ({
    payload: { id },
}));

// Learns a recipe from a schematic (Blacksmith Step 4b); permanent.
export const learnRecipe = createAction("LEARN_RECIPE", (id: string) => ({
    payload: { id },
}));

export const addSpecial = createAction("ADD_SPECIAL", (id: string) => ({
    payload: { id },
}));

export const sellComponentStack = createAction("SELL_COMPONENT_STACK", (stackId: string) => ({
    payload: { stackId },
}));

// A non-minion kill of bestiary entry `id` (#636): a species, or its miniboss
// (`miniboss:<species>`). Unknown ids are ignored.
export const recordKill = createAction("RECORD_KILL", (id: string) => ({
    payload: { id },
}));

// The player picked up `drop` (a loot-table entry name) from bestiary entry `id`.
export const recordDrop = createAction("RECORD_DROP", (id: string, drop: string) => ({
    payload: { id, drop },
}));

export const addLoot = createAction("ADD_LOOT", (id: string) => ({
    payload: { id },
}));

export const addXP = createAction("ADD_XP", (value: number) => ({
    payload: { value },
}));

// Pay for an armory restock at `now` (ms since epoch). Does nothing if the
// player can't afford it; the caller restocks only when coins went down.
export const payArmoryRestock = createAction("PAY_ARMORY_RESTOCK", (now: number) => ({
    payload: { now },
}));

export const buyLoot = createAction("BUY_LOOT", (loot: LootItem) => ({
    payload: { loot },
}));

export const equipLoot = createAction("EQUIP_LOOT", (loot: LootItem) => ({
    payload: { loot },
}));

export const loadGame = createAction("LOAD_GAME", (state: Partial<GameState>) => ({
    payload: { state },
}));

export const selectCharacter = createAction("SELECT_CHARACTER", (character: PlayerName) => ({
    payload: { character },
}));

// Ascend with a second class (docs/specs/ascension.md). The altar trial (step 6)
// dispatches it on a win; refused below level ASCENSION_LEVEL or if ascended.
export const ascend = createAction("ASCEND", (second: PlayerName) => ({
    payload: { second },
}));

// Swap the second class at the altar for RESPEC_COST (docs/specs/ascension.md,
// step 7b). No trial; refused unless ascended, in town and able to pay.
export const respecAscension = createAction("RESPEC_ASCENSION", (second: PlayerName) => ({
    payload: { second },
}));

// God-mode testing aid: `ascend` without the level gate. Only the God mode
// settings UI dispatches it.
// God-mode testing aid: learn every passive (keeps the order of those already
// learned, appends the rest).
export const godModeLearnAllPassives = createAction("GOD_MODE_LEARN_ALL_PASSIVES");

export const godModeAscend = createAction("GOD_MODE_ASCEND", (second: PlayerName) => ({
    payload: { second },
}));

export const selectLoot = createAction("SELECT_LOOT", (loot: LootItem) => ({
    payload: { loot },
}));

export const sellLoot = createAction("SELL_LOOT", (loot: LootItem) => ({
    payload: { loot },
}));

export const setBaseStats = createAction(
    "SET_BASE_STATS",
    (base_stats: PlayerStats | Record<string, ResourceStats>) => ({
        payload: { base_stats },
    })
);

export const setLevel = createAction("SET_LEVEL", (level: Level) => ({
    payload: { level },
}));

// God-mode testing control: update total XP with the level so entering another
// scene (which derives level from XP) preserves the chosen level.
export const godModeSetLevel = createAction("GOD_MODE_SET_LEVEL", (level: number) => ({
    payload: { level },
}));

export const setSaveSlot = createAction("SET_SAVE_SLOT", (saveSlot: string) => ({
    payload: { saveSlot },
}));

export const setStats = createAction(
    "SET_STATS",
    (stats: PlayerStats | Record<string, ResourceStats>) => ({
        payload: { stats },
    })
);

export const switchUi = createAction("SWITCH_UI", (menu: string) => ({
    payload: { menu },
}));

export const toggleFilter = createAction("TOGGLE_FILTER", (key: string) => ({
    payload: { key },
}));

export const toggleHUD = createAction("TOGGLE_HUD", (showHUD: boolean) => ({
    payload: { showHUD },
}));

export const toggleUi = createAction("TOGGLE_UI", (menu: string | undefined) => ({
    payload: { menu },
}));

export const unequipLoot = createAction("UNEQUIP_LOOT", (loot: LootItem) => ({
    payload: { loot },
}));

export const updateBaseStats = createAction(
    "UPDATE_BASE_STATS",
    (base_stats: Partial<PlayerStats>) => ({
        payload: { base_stats },
    })
);

export const updateStats = createAction("UPDATE_STATS", (stats: Partial<PlayerStats>) => ({
    payload: { stats },
}));

export const requestTravel = createAction("REQUEST_TRAVEL", (destination: TravelDestination) => ({
    payload: { destination },
}));

export const clearTravelRequest = createAction("CLEAR_TRAVEL_REQUEST");

// Start the ascension trial with `second` as the pick (the altar's picker).
export const requestTrial = createAction("REQUEST_TRIAL", (second: PlayerName) => ({
    payload: { second },
}));

export const clearTrialRequest = createAction("CLEAR_TRIAL_REQUEST");
export const requestDebugSpawn = createAction(
    "REQUEST_DEBUG_SPAWN",
    (id: EnemyType, miniboss: boolean) => ({ payload: { id, miniboss } })
);

export const clearDebugSpawnRequest = createAction("CLEAR_DEBUG_SPAWN_REQUEST");

export const setPlayerBanes = createAction("SET_PLAYER_BANES", (banes: ActiveBane[]) => ({
    payload: { banes },
}));

export const setPlayerBoons = createAction("SET_PLAYER_BOONS", (boons: ActiveBoon[]) => ({
    payload: { boons },
}));

export const setPlayerStacks = createAction("SET_PLAYER_STACKS", (stacks: ActiveStack[]) => ({
    payload: { stacks },
}));

export const setExplored = createAction("SET_EXPLORED", (biome: BiomeId, data: string) => ({
    payload: { biome, data },
}));

export const setCurrentArea = createAction("SET_CURRENT_AREA", (area: string) => ({
    payload: { area },
}));

export const setPlayerPosition = createAction(
    "SET_PLAYER_POSITION",
    (position: { x: number; y: number }) => ({
        payload: { position },
    })
);

// Read one scroll: learn the spell at the scroll's level, or raise it to that
// level. Refused (no-op) when the spell is off-class, the player holds no such
// scroll, or the scroll is not above the spell's current level. A newly learned
// spell fills the first empty active slot — allowed anywhere, even mid-run.
export const readScroll = createAction("READ_SCROLL", (spell: SpellType, level: SpellLevel) => ({
    payload: { spell, level },
}));

// Pick up one scroll item (#385): it goes unread into `scrolls` at its level.
export const addScroll = createAction("ADD_SCROLL", (spell: SpellType, level: SpellLevel) => ({
    payload: { spell, level },
}));

// Put a learned spell in an active slot (or empty it with null). A spell sits
// in at most one slot: choosing one already slotted elsewhere swaps the two
// slots. Refused outside town (loadout changes are town-only).
export const equipAbility = createAction(
    "EQUIP_ABILITY",
    (slot: number, spell: SpellType | null) => ({
        payload: { slot, spell },
    })
);

// Sell `count` scrolls of a spell at a level (clamped to what is held).
export const sellScroll = createAction(
    "SELL_SCROLL",
    (spell: SpellType, level: SpellLevel, count: number) => ({
        payload: { spell, level, count },
    })
);

// Pick up one passive scroll (#894): it goes unread into `passiveScrolls`.
export const addPassiveScroll = createAction("ADD_PASSIVE_SCROLL", (id: PassiveType) => ({
    payload: { id },
}));

// A passive drop of `id` was rolled (#900), at loot time rather than pickup:
// advance the legendary pity count by its tier (a legendary resets it).
export const advancePassivePity = createAction("ADVANCE_PASSIVE_PITY", (id: PassiveType) => ({
    payload: { id },
}));

// Read one passive scroll (docs/specs/passives.md): learn the passive and fill
// the first empty unlocked passive slot, if any (otherwise it only learns) —
// allowed anywhere, even mid-run. Refused (no-op)
// when the passive is already learned, no such scroll is held, or it is gated:
// an epic needs its school, a legendary its named ability's school.
export const readPassiveScroll = createAction("READ_PASSIVE_SCROLL", (id: PassiveType) => ({
    payload: { id },
}));

// Put a learned passive in a passive slot (or empty it with null). A passive sits
// in at most one slot: choosing one already slotted elsewhere swaps the two
// slots. Refused outside town, like equipAbility, and for a slot still locked
// at the player's level.
export const equipPassive = createAction(
    "EQUIP_PASSIVE",
    (slot: number, id: PassiveType | null) => ({
        payload: { slot, id },
    })
);

// Sell `count` passive scrolls (clamped to what is held) for PASSIVE_SELL_VALUE
// of the passive's tier each. Town only, like sellScroll.
export const sellPassiveScroll = createAction(
    "SELL_PASSIVE_SCROLL",
    (id: PassiveType, count: number) => ({
        payload: { id, count },
    })
);

// Pick up one sealed scroll (#1060) of `school`. It also advances the seal pity
// count: one of the player's schools resets it, any other adds one.
export const addSealedScroll = createAction("ADD_SEALED_SCROLL", (school: SchoolType) => ({
    payload: { school },
}));

// Save the offer for a held seal (Arcanum → Unseal). Ignored when one is
// already saved (no rerolls), no such seal is held, or the offer isn't one
// sealOffer could roll. Roll it with rollSealOffer.
export const openSeal = createAction("OPEN_SEAL", (school: SchoolType, offer: SpellType[]) => ({
    payload: { school, offer },
}));

// Pick `spell` from a held seal's saved offer: the seal is used up, its offer
// cleared, and an L1 scroll of the spell added unread. Town only.
export const unseal = createAction("UNSEAL", (school: SchoolType, spell: SpellType) => ({
    payload: { school, spell },
}));

// Sell `count` sealed scrolls (clamped to what is held) for an L1 scroll's
// value each. Town only, like sellScroll. Selling the last clears its offer.
export const sellSealedScroll = createAction(
    "SELL_SEALED_SCROLL",
    (school: SchoolType, count: number) => ({
        payload: { school, count },
    })
);

/**
 * The offer to save for a held seal: sealOffer from the player's abilities.
 * Rolled outside the reducer so it stays pure; `rng` is injectable for tests.
 */
export const rollSealOffer = (
    state: Pick<GameState, "character" | "ascension" | "learnedSpells" | "scrolls">,
    school: SchoolType,
    rng: () => number = Math.random
): SpellType[] => sealOffer(school, state, rng);

// The random specials a passive dispel returns: PASSIVE_DISPEL_RETURN[tier]
// picks from the slottable specials (never the Soul Prism). Rolled in the
// action creator so the reducer stays pure; `rng` is injectable for tests.
export const rollPassiveDispelSpecials = (
    id: PassiveType,
    rng: () => number = Math.random
): string[] => {
    if (!isPassiveType(id)) return [];
    const pool = SPECIAL_ITEMS.filter(isSlottableSpecial).map((special) => special.id);
    const count = PASSIVE_DISPEL_RETURN[PASSIVE_DEFS[id].tier].specials;
    return Array.from(
        { length: count },
        () => pool[Math.min(Math.floor(rng() * pool.length), pool.length - 1)]!
    );
};

// Dispel one passive scroll (town only) for SCROLL_DISPEL_COST coins: returns
// its tier's PASSIVE_DISPEL_RETURN components and specials. Refused without a
// scroll or enough coins. Learned or not, any held scroll can be dispelled.
export const dispelPassiveScroll = createAction(
    "DISPEL_PASSIVE_SCROLL",
    (id: PassiveType, rng: () => number = Math.random) => ({
        payload: { id, specials: rollPassiveDispelSpecials(id, rng) },
    })
);

// Arcanum Attune (#901): 1 epic passive scroll + PASSIVE_ATTUNE_COST.specials
// specials (any slottable ones, in any mix) + coins → 1 legendary passive scroll
// of the epic's school, unlearned ones first. Town only; refused when an input
// is missing. Off-school epics attune too. The roll is made in the action
// creator so the reducer stays pure; `rng` is injectable for tests.
export const attunePassiveScroll = createAction(
    "ATTUNE_PASSIVE_SCROLL",
    (id: PassiveType, specials: readonly string[], rng: () => number = Math.random) => ({
        payload: { id, specials: [...specials], roll: rng() },
    })
);

// Arcanum Merge (#386): 3 scrolls of a spell at one level → 1 of the next level.
// Off-class scrolls merge too. Refused outside town, at max level, or when fewer
// than 3 are held.
export const combineScrolls = createAction(
    "COMBINE_SCROLLS",
    (spell: SpellType, level: SpellLevel) => ({
        payload: { spell, level },
    })
);

// Arcanum crafting (#580). All town-only and all-or-nothing; the guards live in
// `src/lib/spellCraft.ts` so the Arcanum's buttons match.
// Trade 1 scroll (any level) to learn its spell's recipe.
export const tradeScroll = createAction("TRADE_SCROLL", (spell: SpellType, level: SpellLevel) => ({
    payload: { spell, level },
}));

// Craft 1 L1 scroll of a learnt recipe from its components, coins and special.
export const craftSpell = createAction("CRAFT_SPELL", (spell: SpellType) => ({
    payload: { spell },
}));

// Craft 1 special item (Soul Prism) from SPECIAL_RECIPES: town only,
// all-or-nothing, no recipe to learn.
export const craftSpecial = createAction("CRAFT_SPECIAL", (id: SpecialCraftId) => ({
    payload: { id },
}));

// Break 1 scroll of a learnt recipe into its components + special (×3 per level
// above L1) for a flat coin fee.
export const dispelScroll = createAction(
    "DISPEL_SCROLL",
    (spell: SpellType, level: SpellLevel) => ({
        payload: { spell, level },
    })
);

const giveScroll = (scrolls: ScrollStock, spell: SpellType, level: SpellLevel) => {
    const byLevel = scrolls[spell] ?? {};
    byLevel[level] = (byLevel[level] ?? 0) + 1;
    scrolls[spell] = byLevel;
};

// Remove `count` scrolls, dropping emptied level and spell entries.
const takeScrolls = (scrolls: ScrollStock, spell: SpellType, level: SpellLevel, count: number) => {
    const byLevel = scrolls[spell];
    if (!byLevel) return;
    const left = (byLevel[level] ?? 0) - count;
    if (left > 0) byLevel[level] = left;
    else delete byLevel[level];
    if (Object.keys(byLevel).length === 0) delete scrolls[spell];
};

// Take `count` seals of a school; the last one clears its saved offer.
const takeSeals = (state: GameState, school: SchoolType, count: number) => {
    const left = (state.sealedScrolls[school] ?? 0) - count;
    if (left > 0) {
        state.sealedScrolls[school] = left;
        return;
    }
    delete state.sealedScrolls[school];
    delete state.sealOffers[school];
};

const takePassiveScrolls = (
    scrolls: GameState["passiveScrolls"],
    id: PassiveType,
    count: number
) => {
    const left = (scrolls[id] ?? 0) - count;
    if (left > 0) scrolls[id] = left;
    else delete scrolls[id];
};

// The base (class + gear) plus the level's flat gains, before boons/passives.
const leveledBase = (state: GameState) =>
    withLevelStats(state.base_stats, state.level?.currentLevel ?? 1);

// Gear changed: the final stats are the base (class + gear + level gains) with
// the active passives applied. A live Player's Boons re-adds any active boon on
// top (it follows base_stats and level) and re-derives on passive / loadout changes.
const syncStats = (state: GameState) => (state.stats = withPassiveStats(leveledBase(state), state));

// Base stats were (re)set or loaded: re-derive every base key of game.stats
// (base + active passives), keeping stats-only keys. Boons are transient, so
// none apply here; a live Player's Boons re-adds an active one (it follows
// base_stats). Unseeded stats stay empty; the Player seeds them.
const deriveStats = (state: GameState): void => {
    if (isEmpty(state.base_stats)) return;
    state.stats = { ...state.stats, ...withPassiveStats(leveledBase(state), state) };
};

// Add one component of `type` to the stacks: fill an existing non-full stack of
// that type before opening a new one; once every stack of the type is at
// stackMax, start a fresh stack (overflow → new stack). Shared by the loot
// pickup (addComponent) and the merchant purchase (buyComponent).
const stackComponent = (components: ComponentStack[], type: ComponentType) => {
    const def = COMPONENT_DEFS[type];
    const stack = components.find((s) => s.type === type && s.quantity < def.stackMax);
    if (stack) {
        stack.quantity += 1;
    } else {
        components.push({ id: Math.random().toString(), type, quantity: 1 });
    }
};

// Re-exported: the Blacksmith and its tests import them from the store.
export { componentTotal, missingMaterials };

// Spend `count` of `type` across the player's stacks, draining partial stacks
// first so the inventory compacts rather than leaving a trail of near-empty
// stacks. Emptied stacks are removed. Callers must have already checked the
// player holds enough (see `missingMaterials`).
const consumeComponent = (components: ComponentStack[], type: ComponentType, count: number) => {
    let left = count;
    // Smallest stacks first: drains the partials before breaking into a full one.
    const stacks = components
        .filter((s) => s.type === type)
        .sort((a, b) => a.quantity - b.quantity);
    for (const stack of stacks) {
        if (left <= 0) break;
        const taken = Math.min(stack.quantity, left);
        stack.quantity -= taken;
        left -= taken;
    }
    remove(components, (s) => s.type === type && s.quantity <= 0);
};

// Mint the finished gear for a recipe. The statline is fixed by the recipe, so
// only the identity is generated: a fresh uuid per craft keeps two copies of the
// same recipe distinct in the inventory (ids are how gear is selected, equipped
// and sold). `color` comes from the same quality→border mapping the Armory uses,
// so a crafted item sits beside a bought one without looking different.
// The recipe's fixed statline, plus the special's bonus when one is slotted:
// added to an existing stat of the same name, else appended. A special with no
// bonus adds nothing (craftItem refuses it anyway).
export const craftedStats = (recipe: Recipe, special?: SpecialItem) => {
    const stats = recipe.result.stats.map((stat) => ({ ...stat }));
    const bonus = special?.bonus;
    if (bonus) {
        const existing = stats.find((stat) => stat.name === bonus.name);
        if (existing) existing.value += bonus.value;
        else stats.push({ ...bonus });
    }
    return stats;
};

const craftedItem = (recipe: Recipe, special?: SpecialItem): LootItem => {
    const { result } = recipe;
    const id = uuid();
    return {
        __typename: "Item",
        id,
        uuid: id,
        name: result.name,
        category: result.category,
        set: result.set,
        icon: result.icon,
        // A special adds its own worth, so the crafted item sells for more.
        cost: result.cost + (special?.cost ?? 0),
        color: colorForQuality(result.quality),
        stats: craftedStats(recipe, special).map((stat) => ({
            id: uuid(),
            name: stat.name,
            value: stat.value,
        })),
    };
};

export const gameReducer = createReducer(initState, (builder) => {
    builder
        .addCase(payArmoryRestock, (state, action: PayloadAction<{ now: number }>) => {
            const { now } = action.payload;
            const restock = state.armoryRestock ?? freshArmoryRestock();
            const cost = restockCost(restock, now);
            if (state.coins < cost) return;
            state.coins -= cost;
            state.armoryRestock = afterRestock(restock, now);
        })
        .addCase(addCoins, (state, action: PayloadAction<{ value: number }>) => {
            state.coins += action.payload.value;
        })
        .addCase(setCoins, (state, action: PayloadAction<{ value: number }>) => {
            state.coins = action.payload.value;
        })
        .addCase(grantStarterItems, (state) => {
            state.coins = STARTER_ITEMS.coins;
            state.components = [];
            for (const type of Object.keys(COMPONENT_DEFS) as ComponentType[]) {
                for (let i = 0; i < STARTER_ITEMS.componentsEach; i++) {
                    stackComponent(state.components, type);
                }
            }
            state.specials = Object.fromEntries(
                SPECIAL_ITEMS.map((special) => [special.id, STARTER_ITEMS.specialsEach])
            );
            state.schematics = starterSchematics();
            // Needs the class, so dispatch after selectCharacter (CharacterCard does).
            state.scrolls = starterScrolls(state.character);
            // Learn the first two kit spells' recipes so Craft/Dispel are
            // testable; the off-class starter scroll is left to Trade.
            state.spellRecipes = isKnownClass(state.character)
                ? CLASS_KITS[state.character].slice(0, 2)
                : [];
        })
        .addCase(addComponent, (state, action: PayloadAction<{ type: ComponentType }>) => {
            const { type } = action.payload;
            // Ignore unknown component types so a stray/corrupt name can't create a
            // stack with no definition (its stackMax/sellValue would be undefined).
            if (!COMPONENT_DEFS[type]) return;
            stackComponent(state.components, type);
        })
        .addCase(buyComponent, (state, action: PayloadAction<{ type: ComponentType }>) => {
            const { type } = action.payload;
            // Unknown types have no definition (and so no price) — ignore them.
            if (!COMPONENT_DEFS[type]) return;
            // Monster parts are hunt-only (#630): the Merchant never sells them.
            if (isMonsterPart(type)) return;
            // The shop must actually hold one: base roll for the current window plus
            // the run's net delta. `partsWindow` is kept current by refreshMerchant,
            // so this stays pure (no Date.now() in the reducer).
            const stock =
                merchantPartsBase(state.merchant.partsWindow, type) +
                (state.merchant.partsDelta[type] ?? 0);
            if (stock <= 0) return;
            const price = componentBuyPrice(type);
            // Refuse the purchase if the player can't afford it, so coins never go
            // negative. The Merchant UI also disables the button, but the reducer is
            // the source of truth. (Stricter than buyLoot, which does not guard.)
            if (state.coins < price) return;
            state.coins -= price;
            // Buying removes one from the shop's stock for this window.
            state.merchant.partsDelta[type] = (state.merchant.partsDelta[type] ?? 0) - 1;
            stackComponent(state.components, type);
        })
        .addCase(setArcanumTab, (state, action: PayloadAction<{ tab: ArcanumTab }>) => {
            if (ARCANUM_TABS.includes(action.payload.tab)) state.arcanumTab = action.payload.tab;
        })
        .addCase(setMerchantMode, (state, action: PayloadAction<{ mode: MerchantMode }>) => {
            state.merchant.mode = action.payload.mode;
        })
        .addCase(refreshMerchant, (state, action: PayloadAction<{ window: number }>) => {
            const { window } = action.payload;
            // Only a genuine window change rolls the stock: wipe the run's net
            // sold/bought part counts so stock returns to the fresh random roll.
            if (window !== state.merchant.partsWindow) {
                state.merchant.partsWindow = window;
                state.merchant.partsDelta = {};
                state.merchant.specialsBought = [];
            }
        })
        .addCase(buySpecial, (state, action: PayloadAction<{ id: string }>) => {
            const { id } = action.payload;
            const special = specialById(id);
            // On sale this window, not already bought, affordable.
            if (!special || !merchantSpecialStock(state.merchant.partsWindow).includes(id)) return;
            const bought = state.merchant.specialsBought;
            if (bought.includes(id)) return;
            const price = specialBuyPrice(special);
            if (state.coins < price) return;
            state.coins -= price;
            bought.push(id);
            state.specials[id] = (state.specials[id] ?? 0) + 1;
        })
        .addCase(buyGear, (state, action: PayloadAction<{ loot: LootItem }>) => {
            const { loot } = action.payload;
            // Only gear the player actually sold to the Merchant is buyable back.
            if (!state.merchant.gearStock.some((l) => l.id === loot.id)) return;
            // No merchant margin on gear: the buy-back price is exactly the sell
            // refund (see sellLoot's `Math.round(loot.cost / 3)`).
            const price = Math.round(loot.cost / 3);
            if (state.coins < price) return;
            state.coins -= price;
            remove(state.merchant.gearStock, (l) => l.id === loot.id);
            // sellLoot also pushed it into the armory `loot` pool; keep them in sync.
            remove(state.loot, (l) => l.id === loot.id);
            state.inventory.push(loot);
        })
        .addCase(
            sellComponent,
            (state, action: PayloadAction<{ stackId: string; count: number }>) => {
                const { stackId, count } = action.payload;
                const stack = state.components.find((s) => s.id === stackId);
                if (!stack) return;
                // Clamp to what the stack actually holds; a non-positive count is a no-op.
                const sold = Math.min(Math.max(count, 0), stack.quantity);
                if (sold === 0) return;
                stack.quantity -= sold;
                state.coins += COMPONENT_DEFS[stack.type].sellValue * sold;
                // Selling raises the Merchant's stock for this window (can exceed
                // MERCHANT_MAX_STOCK; wiped when the window rolls over).
                state.merchant.partsDelta[stack.type] =
                    (state.merchant.partsDelta[stack.type] ?? 0) + sold;
                if (stack.quantity <= 0) remove(state.components, (s) => s.id === stackId);
            }
        )
        .addCase(buySchematic, (state, action: PayloadAction<{ id: string; window: number }>) => {
            const { id, window } = action.payload;
            const recipe = recipeById(id);
            // All-or-nothing: on sale this window, not yet known, affordable.
            if (!recipe || !schematicStock(window).includes(id)) return;
            if (state.recipes.includes(id)) return;
            const price = schematicPrice(recipe);
            if (state.coins < price) return;
            state.coins -= price;
            state.recipes.push(id);
        })
        .addCase(learnSchematic, (state, action: PayloadAction<{ id: string }>) => {
            const { id } = action.payload;
            if (!recipeById(id) || state.recipes.includes(id)) return;
            if ((state.schematics[id] ?? 0) < 1) return;
            takeSchematic(state.schematics, id);
            state.recipes.push(id);
        })
        .addCase(addSchematic, (state, action: PayloadAction<{ id: string }>) => {
            const { id } = action.payload;
            if (!recipeById(id)) return;
            state.schematics[id] = (state.schematics[id] ?? 0) + 1;
        })
        .addCase(sellSchematic, (state, action: PayloadAction<{ id: string }>) => {
            const { id } = action.payload;
            const recipe = recipeById(id);
            if (state.currentArea !== "town") return;
            if (!recipe || (state.schematics[id] ?? 0) < 1) return;
            takeSchematic(state.schematics, id);
            state.coins += schematicSellValue(recipe);
        })
        .addCase(learnRecipe, (state, action: PayloadAction<{ id: string }>) => {
            const { id } = action.payload;
            // Unknown ids have no recipe, and a known one is already learnt.
            if (!recipeById(id) || state.recipes.includes(id)) return;
            state.recipes.push(id);
        })
        .addCase(addSpecial, (state, action: PayloadAction<{ id: string }>) => {
            const { id } = action.payload;
            // Unknown ids have no definition — ignore them, like addComponent.
            if (!specialById(id)) return;
            state.specials[id] = (state.specials[id] ?? 0) + 1;
        })
        .addCase(
            craftItem,
            (state, action: PayloadAction<{ recipeId: string; specialId?: string }>) => {
                const recipe = recipeById(action.payload.recipeId);
                // Unknown id, or a recipe the player has not learnt — neither can be
                // crafted. The Blacksmith only offers known recipes, but the reducer
                // is the source of truth (same stance as buyComponent).
                if (!recipe || !state.recipes.includes(recipe.id)) return;
                // Materials and coins are both all-or-nothing: refuse outright rather
                // than partially consuming, so a short craft can't eat the player's
                // components or push coins negative.
                if (Object.keys(missingMaterials(state.components, recipe)).length > 0) return;
                if (state.coins < recipe.coins) return;
                // A slotted special must be known and owned, or the whole craft is
                // refused — all-or-nothing, like materials and coins.
                const { specialId } = action.payload;
                const special = specialId ? specialById(specialId) : undefined;
                if (specialId && (!special || (state.specials[specialId] ?? 0) < 1)) return;
                // A special with no bonus (Soul Prism) is not a Blacksmith modifier.
                if (special && !isSlottableSpecial(special)) return;

                for (const [type, count] of Object.entries(recipe.materials) as Array<
                    [ComponentType, number]
                >) {
                    consumeComponent(state.components, type, count);
                }
                state.coins -= recipe.coins;
                if (special) {
                    state.specials[special.id]! -= 1;
                    if (state.specials[special.id]! <= 0) delete state.specials[special.id];
                }
                state.inventory.push(craftedItem(recipe, special));
            }
        )
        .addCase(sellComponentStack, (state, action: PayloadAction<{ stackId: string }>) => {
            const { stackId } = action.payload;
            const stack = state.components.find((s) => s.id === stackId);
            if (!stack) return;
            state.coins += COMPONENT_DEFS[stack.type].sellValue * stack.quantity;
            state.merchant.partsDelta[stack.type] =
                (state.merchant.partsDelta[stack.type] ?? 0) + stack.quantity;
            remove(state.components, (s) => s.id === stackId);
        })
        .addCase(recordKill, (state, action: PayloadAction<{ id: string }>) => {
            const { id } = action.payload;
            if (!isBestiaryId(id)) return;
            const entry = (state.bestiary[id] ??= { kills: 0, seenDrops: [] });
            entry.kills += 1;
        })
        .addCase(recordDrop, (state, action: PayloadAction<{ id: string; drop: string }>) => {
            const { id, drop } = action.payload;
            if (!isBestiaryId(id)) return;
            const entry = (state.bestiary[id] ??= { kills: 0, seenDrops: [] });
            if (!entry.seenDrops.includes(drop)) entry.seenDrops.push(drop);
        })
        .addCase(addLoot, (state, action: PayloadAction<{ id: string }>) => {
            const loot = state.loot.find((l) => l.id === action.payload.id);
            if (loot) {
                state.inventory.push(loot);
            }
        })
        .addCase(addXP, (state, action: PayloadAction<{ value: number }>) => {
            // XP past the level cap (100) is discarded.
            state.xp = clampXp(state.xp + action.payload.value);
        })
        .addCase(buyLoot, (state, action: PayloadAction<{ loot: LootItem }>) => {
            const { loot } = action.payload;
            remove(state.loot, (l) => l.id === loot.id);
            state.inventory.push(loot);
            state.coins -= loot.cost;
            state.selected = null;
        })
        .addCase(equipLoot, (state, action: PayloadAction<{ loot: LootItem }>) => {
            const {
                loot,
                loot: { stats },
            } = action.payload;
            (state.equipment as Record<string, LootItem | null>)[action.payload.loot.set] = loot;
            remove(state.inventory, (l) => l.id === loot.id);
            stats.map((s) => {
                const current = state.base_stats[s.name];
                if (typeof current === "number") {
                    state.base_stats[s.name] = current + appliedStatValue(s.name, s.value);
                }
            });
            syncStats(state);
        })
        .addCase(loadGame, (state, action: PayloadAction<{ state: Partial<GameState> }>) => {
            // Migration: pre-overhaul saves stored components as individual
            // `crafting`-category LootItems inside `inventory`, plus a now-removed
            // `crafting` slice. Discard both (maintainer-confirmed) and guarantee the
            // new `components` slice exists. Only `category === "crafting"` items are
            // dropped, so gear is never touched. Never throws on a partial save.
            //
            // Migration: saves written before the wave mechanic was removed carry
            // a `wave` counter, and saves from before the kill count was removed
            // (#594) carry `enemiesRemaining`/`bossActive`. All were run state the
            // scene overwrote on entry, so drop them.
            const loaded = action.payload.state as GameState & {
                crafting?: unknown;
                wave?: unknown;
                enemiesRemaining?: unknown;
                bossActive?: unknown;
            };
            const inventory = (loaded.inventory ?? []).filter(
                (item) => item.category !== "crafting"
            );
            delete loaded.crafting;
            delete loaded.wave;
            delete loaded.enemiesRemaining;
            delete loaded.bossActive;
            const character = isKnownClass(loaded.character) ? loaded.character : null;
            // Saves written before ascension (or with a bad field) load not ascended.
            const ascension = migrateAscension(character, loaded.ascension);
            const next = {
                ...loaded,
                inventory,
                // A save holding XP past the level cap loads at the cap.
                ...(typeof loaded.xp === "number" ? { xp: clampXp(loaded.xp) } : {}),
                components: loaded.components ?? [],
                // Saves written before the Blacksmith carry no recipe list. Seed
                // them with the starters rather than an empty set, so an existing
                // character isn't locked out of crafting until a schematic drops.
                recipes: loaded.recipes ?? [...INITIAL_RECIPES],
                // Saves written before special items (Step 4d) own none.
                specials: loaded.specials ?? {},
                // Saves written before the minimap have explored nothing.
                explored: loaded.explored ?? {},
                // Saves written before held schematics own none; bad entries drop.
                schematics: migrateSchematics(loaded.schematics),
                // Transient: a request captured mid-save would teleport the
                // player on load.
                travelRequest: null,
                trialRequest: null,
                debugSpawnRequest: null,
                // Ephemeral shop stock — loading a save is a reset, so the
                // Merchant starts fresh rather than restoring any saved stock.
                merchant: freshMerchant(),
                // Saves written before restock costs start fresh.
                armoryRestock: migrateArmoryRestock(loaded.armoryRestock),
                arcanumTab: "merge",
                // Transient: banes belong to the run that applied them.
                playerBanes: [],
                playerBoons: [],
                playerStacks: [],
                // Saves written before the bestiary (#636) have seen nothing.
                bestiary: migrateBestiary(loaded.bestiary),
                // Saves written before abilities get the class kit at L1 and the
                // kit loadout; unknown spell ids are dropped.
                ascension,
                ...migrateAbilities(
                    character,
                    ascension,
                    loaded as unknown as Record<string, unknown>
                ),
            } as GameState;
            syncAscendedStats(next);
            // Saved stats may predate the loaded passives (or carry a boon).
            deriveStats(next);
            return next;
        })
        .addCase(ascend, (state, action: PayloadAction<{ second: PlayerName }>) => {
            applyAscend(state, action.payload.second, false);
        })
        .addCase(godModeAscend, (state, action: PayloadAction<{ second: PlayerName }>) => {
            applyAscend(state, action.payload.second, true);
        })
        .addCase(respecAscension, (state, action: PayloadAction<{ second: PlayerName }>) => {
            applyRespec(state, action.payload.second);
        })
        .addCase(selectLoot, (state, action: PayloadAction<{ loot: LootItem }>) => {
            state.selected = action.payload.loot;
        })
        .addCase(selectCharacter, (state, action: PayloadAction<{ character: PlayerName }>) => {
            const { character } = action.payload;
            // A different character means a new game: seed its class kit. Loading a
            // save dispatches loadGame and then selectCharacter with the same
            // character, so the loaded abilities are kept.
            // A new game also starts not ascended.
            const fresh =
                state.character !== character
                    ? { ...seedAbilities(character), ascension: null, explored: {} }
                    : {};
            return { ...state, showUi: false, ...action.payload, ...fresh };
        })
        .addCase(
            readScroll,
            (state, action: PayloadAction<{ spell: SpellType; level: SpellLevel }>) => {
                const { spell, level } = action.payload;
                if (!isKnownSpell(spell) || !isSpellLevel(level)) return;
                if (!canLearn(state.character, state.ascension, spell)) return;
                if ((state.scrolls[spell]?.[level] ?? 0) < 1) return;
                const current = state.learnedSpells[spell];
                if (current !== undefined && level <= current) return;

                state.learnedSpells[spell] = level;
                takeScrolls(state.scrolls, spell, level, 1);
                if (current === undefined && !state.abilityLoadout.includes(spell)) {
                    const empty = state.abilityLoadout.indexOf(null);
                    if (empty !== -1) state.abilityLoadout[empty] = spell;
                }
            }
        )
        .addCase(
            addScroll,
            (state, action: PayloadAction<{ spell: SpellType; level: SpellLevel }>) => {
                const { spell, level } = action.payload;
                // Unknown spells or levels have no scroll — ignore them, like addSpecial.
                if (!isKnownSpell(spell) || !isSpellLevel(level)) return;
                giveScroll(state.scrolls, spell, level);
            }
        )
        .addCase(
            equipAbility,
            (state, action: PayloadAction<{ slot: number; spell: SpellType | null }>) => {
                const { slot, spell } = action.payload;
                if (state.currentArea !== "town") return;
                if (!Number.isInteger(slot) || slot < 0 || slot >= ABILITY_SLOTS) return;
                if (spell === null) {
                    state.abilityLoadout[slot] = null;
                    return;
                }
                // A dormant spell (school not available) can't be slotted.
                if (
                    !state.learnedSpells[spell] ||
                    !canLearn(state.character, state.ascension, spell)
                )
                    return;
                const from = state.abilityLoadout.indexOf(spell);
                // Swap: the slot's previous occupant (or empty) moves to where the
                // spell was.
                if (from !== -1) state.abilityLoadout[from] = state.abilityLoadout[slot] ?? null;
                state.abilityLoadout[slot] = spell;
            }
        )
        .addCase(
            sellScroll,
            (
                state,
                action: PayloadAction<{ spell: SpellType; level: SpellLevel; count: number }>
            ) => {
                const { spell, level, count } = action.payload;
                // Selling is a town action (the Sell button only shows there).
                if (state.currentArea !== "town") return;
                if (!isSpellLevel(level)) return;
                // NaN/Infinity would slip past the clamp and corrupt coins.
                if (!Number.isFinite(count)) return;
                const held = state.scrolls[spell]?.[level] ?? 0;
                // Clamp to what is held; a non-positive count is a no-op.
                const sold = Math.min(Math.max(Math.floor(count), 0), held);
                if (sold === 0) return;
                takeScrolls(state.scrolls, spell, level, sold);
                state.coins += SCROLL_SELL_VALUE[level] * sold;
            }
        )
        .addCase(addPassiveScroll, (state, action: PayloadAction<{ id: PassiveType }>) => {
            const { id } = action.payload;
            // Unknown passives have no scroll — ignore them, like addScroll.
            if (!isPassiveType(id)) return;
            state.passiveScrolls[id] = (state.passiveScrolls[id] ?? 0) + 1;
        })
        .addCase(advancePassivePity, (state, action: PayloadAction<{ id: PassiveType }>) => {
            const { id } = action.payload;
            if (!isPassiveType(id)) return;
            state.passivePity = nextPassivePity(state.passivePity, PASSIVE_DEFS[id].tier);
        })
        .addCase(addSealedScroll, (state, action: PayloadAction<{ school: SchoolType }>) => {
            const { school } = action.payload;
            if (!isBaseSchool(school)) return;
            state.sealedScrolls[school] = (state.sealedScrolls[school] ?? 0) + 1;
            state.sealPity = nextSealPity(state.sealPity, school, state.character, state.ascension);
        })
        .addCase(
            openSeal,
            (state, action: PayloadAction<{ school: SchoolType; offer: SpellType[] }>) => {
                const { school, offer } = action.payload;
                if (!isBaseSchool(school) || !Array.isArray(offer)) return;
                if ((state.sealedScrolls[school] ?? 0) < 1) return;
                // No rerolls: the first saved offer stands.
                if (state.sealOffers[school]) return;
                if (!isValidOffer(school, offer, state.character, state.ascension)) return;
                state.sealOffers[school] = [...offer];
            }
        )
        .addCase(
            unseal,
            (state, action: PayloadAction<{ school: SchoolType; spell: SpellType }>) => {
                const { school, spell } = action.payload;
                // Unsealing is a town action (Arcanum → Unseal).
                if (state.currentArea !== "town") return;
                if (!isBaseSchool(school)) return;
                if ((state.sealedScrolls[school] ?? 0) < 1) return;
                if (!state.sealOffers[school]?.includes(spell)) return;
                // The offer belongs to this seal: clear it even when more are held.
                delete state.sealOffers[school];
                takeSeals(state, school, 1);
                giveScroll(state.scrolls, spell, 1);
            }
        )
        .addCase(
            sellSealedScroll,
            (state, action: PayloadAction<{ school: SchoolType; count: number }>) => {
                const { school, count } = action.payload;
                if (state.currentArea !== "town") return;
                if (!isBaseSchool(school)) return;
                if (!Number.isFinite(count)) return;
                const held = state.sealedScrolls[school] ?? 0;
                const sold = Math.min(Math.max(Math.floor(count), 0), held);
                if (sold === 0) return;
                takeSeals(state, school, sold);
                state.coins += SCROLL_SELL_VALUE[1] * sold;
            }
        )
        .addCase(readPassiveScroll, (state, action: PayloadAction<{ id: PassiveType }>) => {
            const { id } = action.payload;
            if (!isPassiveType(id)) return;
            if (state.learnedPassives.includes(id)) return;
            if ((state.passiveScrolls[id] ?? 0) < 1) return;
            if (!hasPassiveSchool(state, id)) return;

            state.learnedPassives.push(id);
            takePassiveScrolls(state.passiveScrolls, id, 1);
            // Auto-equip fills only an unlocked slot; with none free it just learns.
            if (!state.passiveLoadout.includes(id)) {
                const empty = firstOpenPassiveSlot(state.passiveLoadout, state.level.currentLevel);
                if (empty !== -1) state.passiveLoadout[empty] = id;
            }
        })
        .addCase(
            equipPassive,
            (state, action: PayloadAction<{ slot: number; id: PassiveType | null }>) => {
                const { slot, id } = action.payload;
                if (state.currentArea !== "town") return;
                if (!Number.isInteger(slot) || slot < 0 || slot >= ABILITY_SLOTS) return;
                // A locked slot (not yet open at this level) can't be changed.
                if (slot >= unlockedPassiveSlots(state.level.currentLevel)) return;
                if (id === null) {
                    state.passiveLoadout[slot] = null;
                    return;
                }
                if (!isPassiveType(id) || !state.learnedPassives.includes(id)) return;
                const from = state.passiveLoadout.indexOf(id);
                // Swap: the slot's previous occupant (or empty) moves to where the
                // passive was.
                if (from !== -1) state.passiveLoadout[from] = state.passiveLoadout[slot] ?? null;
                state.passiveLoadout[slot] = id;
            }
        )
        .addCase(
            sellPassiveScroll,
            (state, action: PayloadAction<{ id: PassiveType; count: number }>) => {
                const { id, count } = action.payload;
                // Selling is a town action, like sellScroll.
                if (state.currentArea !== "town") return;
                if (!isPassiveType(id)) return;
                // NaN/Infinity would slip past the clamp and corrupt coins.
                if (!Number.isFinite(count)) return;
                const held = state.passiveScrolls[id] ?? 0;
                // Clamp to what is held; a non-positive count is a no-op.
                const sold = Math.min(Math.max(Math.floor(count), 0), held);
                if (sold === 0) return;
                takePassiveScrolls(state.passiveScrolls, id, sold);
                state.coins += PASSIVE_SELL_VALUE[PASSIVE_DEFS[id].tier] * sold;
            }
        )
        .addCase(
            dispelPassiveScroll,
            (state, action: PayloadAction<{ id: PassiveType; specials: string[] }>) => {
                const { id, specials } = action.payload;
                if (state.currentArea !== "town") return;
                if (!isPassiveType(id)) return;
                if ((state.passiveScrolls[id] ?? 0) < 1) return;
                if (state.coins < SCROLL_DISPEL_COST) return;
                const yieldDef = PASSIVE_DISPEL_RETURN[PASSIVE_DEFS[id].tier];
                // The rolled specials must match the tier's count and be slottable.
                if (!Array.isArray(specials) || specials.length !== yieldDef.specials) return;
                const slottable = (sid: string) => {
                    const special = specialById(sid);
                    return !!special && isSlottableSpecial(special);
                };
                if (!specials.every(slottable)) return;

                takePassiveScrolls(state.passiveScrolls, id, 1);
                state.coins -= SCROLL_DISPEL_COST;
                for (const [type, count] of Object.entries(yieldDef.materials) as Array<
                    [ComponentType, number]
                >) {
                    for (let i = 0; i < count; i++) stackComponent(state.components, type);
                }
                for (const sid of specials) state.specials[sid] = (state.specials[sid] ?? 0) + 1;
            }
        )
        .addCase(
            attunePassiveScroll,
            (
                state,
                action: PayloadAction<{ id: PassiveType; specials: string[]; roll: number }>
            ) => {
                const { id, specials, roll } = action.payload;
                if (state.currentArea !== "town") return;
                if (!isPassiveType(id) || !Array.isArray(specials)) return;
                if (typeof roll !== "number" || !(roll >= 0 && roll < 1)) return;
                if (!attuneStatus(state, id, specials).enabled) return;
                const result = attuneOutcome(state.learnedPassives, id, roll);
                if (!result) return;

                takePassiveScrolls(state.passiveScrolls, id, 1);
                for (const sid of specials) {
                    state.specials[sid]! -= 1;
                    if (state.specials[sid]! <= 0) delete state.specials[sid];
                }
                state.coins -= PASSIVE_ATTUNE_COST.coins;
                state.passiveScrolls[result] = (state.passiveScrolls[result] ?? 0) + 1;
            }
        )
        .addCase(
            combineScrolls,
            (state, action: PayloadAction<{ spell: SpellType; level: SpellLevel }>) => {
                const { spell, level } = action.payload;
                if (state.currentArea !== "town") return;
                if (!isKnownSpell(spell) || !isSpellLevel(level)) return;
                const next = level + 1;
                if (!isSpellLevel(next)) return;
                if ((state.scrolls[spell]?.[level] ?? 0) < SCROLL_MERGE_COUNT) return;
                takeScrolls(state.scrolls, spell, level, SCROLL_MERGE_COUNT);
                giveScroll(state.scrolls, spell, next);
            }
        )
        .addCase(
            tradeScroll,
            (state, action: PayloadAction<{ spell: SpellType; level: SpellLevel }>) => {
                const { spell, level } = action.payload;
                if (state.currentArea !== "town") return;
                if (!isKnownSpell(spell) || !isSpellLevel(level)) return;
                if (!tradeStatus(state, spell, level).enabled) return;
                takeScrolls(state.scrolls, spell, level, 1);
                state.spellRecipes.push(spell);
            }
        )
        .addCase(craftSpell, (state, action: PayloadAction<{ spell: SpellType }>) => {
            const { spell } = action.payload;
            if (state.currentArea !== "town") return;
            if (!isKnownSpell(spell)) return;
            if (!craftStatus(state, spell).enabled) return;
            const recipe = SPELL_RECIPES[spell];
            for (const [type, count] of Object.entries(recipe.materials) as Array<
                [ComponentType, number]
            >) {
                consumeComponent(state.components, type, count);
            }
            state.coins -= recipe.coins;
            state.specials[recipe.special]! -= 1;
            if (state.specials[recipe.special]! <= 0) delete state.specials[recipe.special];
            giveScroll(state.scrolls, spell, 1);
        })
        .addCase(craftSpecial, (state, action: PayloadAction<{ id: SpecialCraftId }>) => {
            const { id } = action.payload;
            if (state.currentArea !== "town") return;
            if (!isSpecialCraftId(id)) return;
            if (!specialCraftStatus(state, id).enabled) return;
            const recipe = SPECIAL_RECIPES[id];
            for (const [sid, count] of Object.entries(recipe.specials)) {
                state.specials[sid]! -= count;
                if (state.specials[sid]! <= 0) delete state.specials[sid];
            }
            state.coins -= recipe.coins;
            state.specials[id] = (state.specials[id] ?? 0) + 1;
        })
        .addCase(
            dispelScroll,
            (state, action: PayloadAction<{ spell: SpellType; level: SpellLevel }>) => {
                const { spell, level } = action.payload;
                if (state.currentArea !== "town") return;
                if (!isKnownSpell(spell) || !isSpellLevel(level)) return;
                if (!dispelStatus(state, spell, level).enabled) return;
                takeScrolls(state.scrolls, spell, level, 1);
                state.coins -= SCROLL_DISPEL_COST;
                const { materials, special, specials } = dispelYield(spell, level);
                for (const [type, count] of Object.entries(materials) as Array<
                    [ComponentType, number]
                >) {
                    for (let i = 0; i < count; i++) stackComponent(state.components, type);
                }
                state.specials[special] = (state.specials[special] ?? 0) + specials;
            }
        )
        .addCase(sellLoot, (state, action: PayloadAction<{ loot: LootItem }>) => {
            const { loot } = action.payload;
            remove(state.inventory, (l) => l.id === loot.id);
            state.loot.push(loot);
            // Sold gear becomes buyable back from the Merchant for the rest of the
            // session (gear stock is not tied to the parts restock window).
            state.merchant.gearStock.push(loot);
            state.coins += Math.round(loot.cost / 3);
            state.selected = null;
        })
        .addCase(
            setBaseStats,
            (
                state,
                action: PayloadAction<{ base_stats: PlayerStats | Record<string, ResourceStats> }>
            ) => {
                state.base_stats = {
                    ...state.base_stats,
                    ...(action.payload.base_stats as Partial<PlayerStats>),
                };
                deriveStats(state);
            }
        )
        .addCase(setLevel, (state, action: PayloadAction<{ level: Level }>) => {
            const changed = state.level?.currentLevel !== action.payload.level.currentLevel;
            state.level = action.payload.level;
            // Level gains are part of the derived stats (withLevelStats).
            if (changed) deriveStats(state);
        })
        .addCase(godModeLearnAllPassives, (state) => {
            if (!state.character) return;
            const missing = PASSIVE_TYPES.filter((id) => !state.learnedPassives.includes(id));
            if (missing.length) state.learnedPassives.push(...missing);
        })
        .addCase(godModeSetLevel, (state, action) => {
            if (!state.character || !Number.isFinite(action.payload.level)) return;
            const currentLevel = Math.min(
                MAX_PLAYER_LEVEL,
                Math.max(1, Math.trunc(action.payload.level))
            );
            state.xp = xpToReachLevel(currentLevel);
            state.level = { currentLevel, xpRemaining: 0, toNextLevel: xpForLevel(currentLevel) };
            deriveStats(state);
            // A lower level can re-lock passive slots: refit the loadout as on load.
            const fitted = fitPassiveLoadout(state.passiveLoadout, currentLevel);
            if (fitted.some((id, i) => id !== state.passiveLoadout[i])) {
                state.passiveLoadout = fitted;
            }
        })
        .addCase(setSaveSlot, (state, action: PayloadAction<{ saveSlot: string }>) => {
            state.saveSlot = action.payload.saveSlot;
        })
        .addCase(
            setStats,
            (
                state,
                action: PayloadAction<{ stats: PlayerStats | Record<string, ResourceStats> }>
            ) => {
                state.stats = { ...state.stats, ...(action.payload.stats as Partial<PlayerStats>) };
            }
        )
        .addCase(switchUi, (state, action: PayloadAction<{ menu: string }>) => {
            // Record where we navigated from so a screen's close button can send
            // the player back to the previous screen instead of closing the UI.
            return { ...state, previousMenu: state.menu, ...action.payload };
        })
        .addCase(toggleFilter, (state, action: PayloadAction<{ key: string }>) => {
            const { key } = action.payload;
            key
                ? state.filters.includes(key)
                    ? pull(state.filters, key)
                    : state.filters.push(key)
                : (state.filters = []);
        })
        .addCase(toggleHUD, (state, action: PayloadAction<{ showHUD: boolean }>) => {
            return { ...state, ...action.payload };
        })
        .addCase(toggleUi, (state, action: PayloadAction<{ menu: string | undefined }>) => {
            return { ...state, showUi: !state.showUi, ...action.payload };
        })
        .addCase(unequipLoot, (state, action: PayloadAction<{ loot: LootItem }>) => {
            const {
                loot,
                loot: { stats },
            } = action.payload;
            (state.equipment as Record<string, LootItem | null>)[loot.set] = null;
            state.inventory.push(loot);
            stats.map((s) => {
                const current = state.base_stats[s.name];
                if (typeof current === "number") {
                    state.base_stats[s.name] = current - appliedStatValue(s.name, s.value);
                }
            });
            syncStats(state);
        })
        .addCase(updateStats, (state, action: PayloadAction<{ stats: Partial<PlayerStats> }>) => {
            mergeWith(state.stats, action.payload.stats, (o: number, s: number) => o + s);
        })
        .addCase(
            requestTravel,
            (state, action: PayloadAction<{ destination: TravelDestination }>) => {
                state.travelRequest = action.payload.destination;
            }
        )
        .addCase(clearTravelRequest, (state) => {
            state.travelRequest = null;
        })
        .addCase(requestTrial, (state, action: PayloadAction<{ second: PlayerName }>) => {
            if (isKnownClass(action.payload.second)) state.trialRequest = action.payload.second;
        })
        .addCase(clearTrialRequest, (state) => {
            state.trialRequest = null;
        })
        .addCase(requestDebugSpawn, (state, action: PayloadAction<DebugSpawnRequest>) => {
            state.debugSpawnRequest = action.payload;
        })
        .addCase(clearDebugSpawnRequest, (state) => {
            state.debugSpawnRequest = null;
        })
        .addCase(setPlayerBanes, (state, action: PayloadAction<{ banes: ActiveBane[] }>) => {
            state.playerBanes = action.payload.banes;
        })
        .addCase(setPlayerStacks, (state, action: PayloadAction<{ stacks: ActiveStack[] }>) => {
            state.playerStacks = action.payload.stacks;
        })
        .addCase(setPlayerBoons, (state, action: PayloadAction<{ boons: ActiveBoon[] }>) => {
            state.playerBoons = action.payload.boons;
        })
        .addCase(setExplored, (state, action: PayloadAction<{ biome: BiomeId; data: string }>) => {
            state.explored[action.payload.biome] = action.payload.data;
        })
        .addCase(setCurrentArea, (state, action: PayloadAction<{ area: string }>) => {
            state.currentArea = action.payload.area;
        })
        .addCase(
            setPlayerPosition,
            (state, action: PayloadAction<{ position: { x: number; y: number } }>) => {
                state.playerPosition = action.payload.position;
            }
        );
});
