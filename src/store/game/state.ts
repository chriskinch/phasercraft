// Game state shape, initial state and the helpers the per-domain reducers share.
import remove from "lodash/remove";
import isEmpty from "lodash/isEmpty";
import { v4 as uuid } from "uuid";
import {
    COMPONENT_DEFS,
    INITIAL_RECIPES,
    RECIPES,
    merchantWindow,
    merchantPartsBase,
    merchantSpecialStock,
    recipeById,
    isSlottableSpecial,
    SPECIAL_ITEMS,
    ABILITY_SLOTS,
    SPELL_LEVELS,
    SPELL_DEFS,
    SPELL_TYPES,
    PASSIVE_DEFS,
    PASSIVE_DISPEL_RETURN,
    isPassiveType,
} from "@/types/game";
import type {
    LootItem,
    PlayerStats,
    Equipment as GameEquipment,
    ComponentStack,
    ComponentType,
    Recipe,
    SpecialItem,
    SpellLevel,
    PassiveType,
    EnemyType,
} from "@/types/game";
import { CLASS_KITS, STARTING_SPELL, canLearn, isKnownClass, isKnownSpell } from "@/lib/classKits";
import {
    ASCENDED_CLASS_DEFS,
    ASCENDED_SCHOOLS,
    ASCENSION_LEVEL,
    ascendedClassFor,
    isAscendedClass,
} from "@/config/classes";
import type { Ascension, SchoolType } from "@/config/classes";
import { componentTotal, missingMaterials } from "@/lib/materials";
import { colorForQuality } from "@/lib/armoryClient";
import { fitPassiveLoadout } from "@/lib/passiveStatus";
import { migrateSeals, nextSealPity, sealOffer } from "@/lib/sealedScrolls";
import type { SealOffers, SealStock } from "@/lib/sealedScrolls";
import { freshArmoryRestock } from "@/lib/armoryRestock";
import type { ArmoryRestockState } from "@/lib/armoryRestock";
import { withPassiveStats } from "@/lib/passives";
import { withLevelStats } from "@/lib/levelStats";
import { RESPEC_COST, respecShortfall } from "@/lib/ascensionAltar";
import type { PlayerName } from "@entities/Player/AssignClass";
import type { SpellType } from "@entities/Spells/AssignSpell";
import type { BiomeId } from "@/scenes/biomes/biomes";
import { STARTING_BIOMES, type BossKills } from "@/lib/biomeUnlocks";
import type { Satchel, TripSnapshot } from "@/lib/haul";
import type { ActiveBane, ActiveBoon, ActiveStack } from "@entities/UI/baneDefs";
import type { Bestiary } from "@/lib/bestiary";
import type { HintKind } from "@/lib/firstHints";
import { freshQuests, type QuestState } from "@/lib/questBoard";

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

export interface Level {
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

export const freshMerchant = (): MerchantState => ({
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
    // Biome unlocks (#1155): biomes the player may travel to, and how many
    // times each biome's boss has died. Persisted; a new game has only the
    // Forest, and saves from before the epic load with every biome.
    unlockedBiomes: BiomeId[];
    bossKills: BossKills;
    // Death haul (#1164): what the player owned when the current trip left
    // town (null in town), and the satchel a death dropped (null if none).
    // Both persisted (src/lib/haul.ts).
    trip: TripSnapshot | null;
    haul: Satchel | null;
    // Biome bosses (#1156): biomes whose boss arena the player has reached,
    // so the picker can name the boss there. Persisted; a new game has none.
    foundArenas: BiomeId[];
    // Progression tool "Go to <biome> boss": the biome whose arena to travel
    // to. Like travelRequest: the tool writes it, the running scene clears it.
    bossTripRequest: BiomeId | null;
    // The town quest board's ladder (#1165, src/lib/questBoard.ts). Persisted.
    quests: QuestState;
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
    // First-time hints already shown to this character (#1163). Persisted;
    // a new character has seen none.
    hintsSeen: HintKind[];
}

export type ScrollStock = GameState["scrolls"];

export type AbilitySlices = Pick<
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

export const emptySlots = (): null[] => Array.from({ length: ABILITY_SLOTS }, () => null);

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

export const takeSchematic = (schematics: Record<string, number>, id: string) => {
    const next = (schematics[id] ?? 0) - 1;
    if (next <= 0) delete schematics[id];
    else schematics[id] = next;
};

// Keep only known recipe ids with a positive integer count.
export const migrateSchematics = (value: unknown): Record<string, number> => {
    if (!isRecord(value)) return {};
    return Object.fromEntries(
        Object.entries(value).filter(
            ([id, n]) => !!recipeById(id) && Number.isInteger(n) && (n as number) > 0
        )
    ) as Record<string, number>;
};

export const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === "object" && value !== null && !Array.isArray(value);

export const isSpellLevel = (value: unknown): value is SpellLevel =>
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
export const migratePassivePity = (value: unknown): number =>
    typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;

export type PassiveSlices = Pick<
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
export const unslotDormant = (state: GameState): void => {
    state.abilityLoadout = state.abilityLoadout.map((spell) =>
        spell && canLearn(state.character, state.ascension, spell) ? spell : null
    );
};

// Ascended resource and auto-attack range replace the base class's values,
// including stale inherited ranges in old saves. Unseeded stats stay empty;
// the Player seeds them with the ascended values.
export const syncAscendedStats = (state: GameState): void => {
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
export const setAscension = (state: GameState, character: PlayerName, second: PlayerName): void => {
    state.ascension = { class: ascendedClassFor(character, second), second };
    syncAscendedStats(state);
    unslotDormant(state);
};

// Lock in `second` (docs/specs/ascension.md). Refused without a character, when
// already ascended, or — unless `ignoreLevel` (god mode) — below ASCENSION_LEVEL.
export const applyAscend = (state: GameState, second: PlayerName, ignoreLevel: boolean): void => {
    if (!isKnownClass(state.character) || !isKnownClass(second)) return;
    if (state.ascension) return;
    if (!ignoreLevel && state.level.currentLevel < ASCENSION_LEVEL) return;
    setAscension(state, state.character, second);
};

// Respec to a new `second` (docs/specs/ascension.md, step 7b): RESPEC_COST paid
// at the altar, applied instantly. All-or-nothing: refused when not ascended,
// for the current second class, outside town, or when short on either cost.
export const applyRespec = (state: GameState, second: PlayerName): void => {
    if (!isKnownClass(state.character) || !isKnownClass(second)) return;
    if (!state.ascension || state.ascension.second === second) return;
    if (state.currentArea !== "town") return;
    if (respecShortfall(state).length > 0) return;
    state.coins -= RESPEC_COST.coins;
    state.specials[RESPEC_COST.special]! -= RESPEC_COST.specials;
    if (state.specials[RESPEC_COST.special]! <= 0) delete state.specials[RESPEC_COST.special];
    setAscension(state, state.character, second);
};

export const initState: GameState = {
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
    unlockedBiomes: [...STARTING_BIOMES],
    bossKills: {},
    trip: null,
    haul: null,
    foundArenas: [],
    bossTripRequest: null,
    quests: freshQuests(),
    merchant: freshMerchant(),
    armoryRestock: freshArmoryRestock(),
    arcanumTab: "merge",
    playerBanes: [],
    playerBoons: [],
    playerStacks: [],
    bestiary: {},
    hintsSeen: [],
    ...seedAbilities(null),
};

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

export const giveScroll = (scrolls: ScrollStock, spell: SpellType, level: SpellLevel) => {
    const byLevel = scrolls[spell] ?? {};
    byLevel[level] = (byLevel[level] ?? 0) + 1;
    scrolls[spell] = byLevel;
};

// Remove `count` scrolls, dropping emptied level and spell entries.
export const takeScrolls = (
    scrolls: ScrollStock,
    spell: SpellType,
    level: SpellLevel,
    count: number
) => {
    const byLevel = scrolls[spell];
    if (!byLevel) return;
    const left = (byLevel[level] ?? 0) - count;
    if (left > 0) byLevel[level] = left;
    else delete byLevel[level];
    if (Object.keys(byLevel).length === 0) delete scrolls[spell];
};

// Take `count` seals of a school; the last one clears its saved offer.
export const takeSeals = (state: GameState, school: SchoolType, count: number) => {
    const left = (state.sealedScrolls[school] ?? 0) - count;
    if (left > 0) {
        state.sealedScrolls[school] = left;
        return;
    }
    delete state.sealedScrolls[school];
    delete state.sealOffers[school];
};

export const takePassiveScrolls = (
    scrolls: GameState["passiveScrolls"],
    id: PassiveType,
    count: number
) => {
    const left = (scrolls[id] ?? 0) - count;
    if (left > 0) scrolls[id] = left;
    else delete scrolls[id];
};

// The base (class + gear) plus the level's flat gains, before boons/passives.
export const leveledBase = (state: GameState) =>
    withLevelStats(state.base_stats, state.level?.currentLevel ?? 1);

// Gear changed: the final stats are the base (class + gear + level gains) with
// the active passives applied. A live Player's Boons re-adds any active boon on
// top (it follows base_stats and level) and re-derives on passive / loadout changes.
export const syncStats = (state: GameState) =>
    (state.stats = withPassiveStats(leveledBase(state), state));

// Base stats were (re)set or loaded: re-derive every base key of game.stats
// (base + active passives), keeping stats-only keys. Boons are transient, so
// none apply here; a live Player's Boons re-adds an active one (it follows
// base_stats). Unseeded stats stay empty; the Player seeds them.
export const deriveStats = (state: GameState): void => {
    if (isEmpty(state.base_stats)) return;
    state.stats = { ...state.stats, ...withPassiveStats(leveledBase(state), state) };
};

// Add one component of `type` to the stacks: fill an existing non-full stack of
// that type before opening a new one; once every stack of the type is at
// stackMax, start a fresh stack (overflow → new stack). Shared by the loot
// pickup (addComponent) and the merchant purchase (buyComponent).
export const stackComponent = (components: ComponentStack[], type: ComponentType) => {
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
export const consumeComponent = (
    components: ComponentStack[],
    type: ComponentType,
    count: number
) => {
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

export const craftedItem = (recipe: Recipe, special?: SpecialItem): LootItem => {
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
