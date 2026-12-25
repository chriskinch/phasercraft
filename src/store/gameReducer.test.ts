// @vitest-environment node
import { describe, it, expect } from "vitest";
import type { BiomeId } from "@/scenes/biomes/biomes";
import {
    gameReducer,
    addCoins,
    setCoins,
    addXP,
    toggleFilter,
    setSaveSlot,
    setCurrentArea,
    setPlayerPosition,
    setPlayerStacks,
    sellLoot,
    buyLoot,
    switchUi,
    addComponent,
    buyComponent,
    buyGear,
    refreshMerchant,
    setMerchantMode,
    sellComponent,
    sellComponentStack,
    craftItem,
    componentTotal,
    missingMaterials,
    loadGame,
    setExplored,
    requestTravel,
    clearTravelRequest,
    requestDebugSpawn,
    clearDebugSpawnRequest,
    equipLoot,
    unequipLoot,
    setBaseStats,
    addSpecial,
    learnRecipe,
    learnSchematic,
    addSchematic,
    sellSchematic,
    starterSchematics,
    buySchematic,
    grantStarterItems,
    starterScrolls,
    STARTER_ITEMS,
    selectCharacter,
    readScroll,
    addScroll,
    equipAbility,
    sellScroll,
    combineScrolls,
    tradeScroll,
    craftSpell,
    dispelScroll,
    setArcanumTab,
    craftSpecial,
    setPlayerBanes,
    ascend,
    clearTrialRequest,
    godModeAscend,
    migrateAscension,
    requestTrial,
    respecAscension,
    recordDrop,
    recordKill,
    godModeSetLevel,
    godModeLearnAllPassives,
} from "./gameReducer";
import type { GameState } from "./gameReducer";
import type { LootItem, SlottableSpecial, SpellLevel, SpellType, PlayerStats } from "@/types/game";
import type { PlayerName } from "@entities/Player/AssignClass";
import { CLASS_KITS, STARTING_SPELL } from "@/lib/classKits";
import { ASCENDED_SCHOOLS } from "@/config/classes";
import { MAX_PLAYER_XP, MAX_PLAYER_LEVEL, xpForLevel, xpToReachLevel } from "@/lib/playerLevel";
import {
    ABILITY_SLOTS,
    SCROLL_SELL_VALUE,
    COMPONENT_DEFS,
    SPECIAL_ITEMS,
    INITIAL_RECIPES,
    componentBuyPrice,
    merchantPartsBase,
    recipeById,
    RECIPES,
    schematicPrice,
    schematicSellValue,
    schematicStock,
    specialById,
    SPELL_DEFS,
    SPELL_TYPES,
    SPELL_RECIPES,
    SCROLL_DISPEL_COST,
    SPECIAL_RECIPES,
    PASSIVE_TYPES,
} from "@/types/game";

// A fixed restock window with a large positive stock delta layered on, so buy
// tests never depend on the current wall-clock window's random base roll.
const STOCKED_WINDOW = 1_000;
const stockedMerchant = () => ({
    mode: "buy" as const,
    partsWindow: STOCKED_WINDOW,
    partsDelta: { scrap: 50, cloth: 50, ichor: 50, bone: 50 },
    specialsBought: [],
    gearStock: [],
});

const makeItem = (overrides: Partial<LootItem> = {}): LootItem => ({
    __typename: "Item",
    id: "item-1",
    category: "weapon",
    color: "#ffffff",
    icon: "sword",
    set: "weapon",
    uuid: "uuid-1",
    stats: [],
    cost: 30,
    name: "Test Sword",
    ...overrides,
});

describe("gameReducer", () => {
    it("has sensible initial state", () => {
        const state = gameReducer(undefined, { type: "@@INIT" });
        expect(state.xp).toBe(0);
        expect(state.coins).toBe(999);
        expect(state.currentArea).toBe("town");
        expect(state.inventory).toEqual([]);
        expect(state.filters).toEqual([]);
    });

    it("addCoins increments coins", () => {
        const initial = gameReducer(undefined, { type: "@@INIT" });
        const next = gameReducer(initial, addCoins(50));
        expect(next.coins).toBe(initial.coins + 50);
    });

    it("setCoins sets coins to an absolute value", () => {
        const initial = gameReducer(undefined, { type: "@@INIT" });
        const next = gameReducer(initial, setCoins(50));
        expect(next.coins).toBe(50);
    });

    it("addXP increments xp", () => {
        const initial = gameReducer(undefined, { type: "@@INIT" });
        const next = gameReducer(initial, addXP(25));
        expect(next.xp).toBe(25);
    });

    it("addXP discards XP past the level-100 cap", () => {
        const initial = gameReducer(undefined, { type: "@@INIT" });
        const near = gameReducer({ ...initial, xp: MAX_PLAYER_XP - 10 }, addXP(25));
        expect(near.xp).toBe(MAX_PLAYER_XP);
        const capped = gameReducer(near, addXP(1000));
        expect(capped.xp).toBe(MAX_PLAYER_XP);
    });

    it("loadGame clamps a save's XP to the level-100 cap", () => {
        const initial = gameReducer(undefined, { type: "@@INIT" });
        const over = gameReducer(initial, loadGame({ ...initial, xp: MAX_PLAYER_XP + 5000 }));
        expect(over.xp).toBe(MAX_PLAYER_XP);
        const under = gameReducer(initial, loadGame({ ...initial, xp: 1234 }));
        expect(under.xp).toBe(1234);
    });

    it("setExplored stores a biome's minimap; old saves load with none", () => {
        const initial = gameReducer(undefined, { type: "@@INIT" });
        expect(initial.explored).toEqual({});
        const next = gameReducer(initial, setExplored("forest", "AAE="));
        expect(next.explored).toEqual({ forest: "AAE=" });
        const { explored: _omit, ...oldSave } = next;
        expect(gameReducer(next, loadGame(oldSave)).explored).toEqual({});
        expect(gameReducer(initial, loadGame(next)).explored).toEqual({ forest: "AAE=" });
    });

    it("a new character starts with an unexplored minimap", () => {
        const initial = gameReducer(undefined, { type: "@@INIT" });
        const played = gameReducer(
            gameReducer(initial, selectCharacter("Mage")),
            setExplored("forest", "AAE=")
        );
        expect(gameReducer(played, selectCharacter("Mage")).explored).toEqual({ forest: "AAE=" });
        expect(gameReducer(played, selectCharacter("Cleric")).explored).toEqual({});
    });

    it("toggleFilter adds, removes, and resets filters", () => {
        const initial = gameReducer(undefined, { type: "@@INIT" });
        const added = gameReducer(initial, toggleFilter("rare"));
        expect(added.filters).toEqual(["rare"]);

        const removed = gameReducer(added, toggleFilter("rare"));
        expect(removed.filters).toEqual([]);

        const withTwo = gameReducer(
            gameReducer(initial, toggleFilter("rare")),
            toggleFilter("epic")
        );
        expect(withTwo.filters).toEqual(["rare", "epic"]);

        const cleared = gameReducer(withTwo, toggleFilter(""));
        expect(cleared.filters).toEqual([]);
    });

    it("switchUi swaps the menu and records the previous one", () => {
        const initial = gameReducer(undefined, { type: "@@INIT" });
        const toMenu = gameReducer({ ...initial, menu: "menu" }, switchUi("settings"));
        // The new screen is shown, and where we came from is remembered so a
        // close button can navigate back to it.
        expect(toMenu.menu).toBe("settings");
        expect(toMenu.previousMenu).toBe("menu");

        const back = gameReducer(toMenu, switchUi("menu"));
        expect(back.menu).toBe("menu");
        expect(back.previousMenu).toBe("settings");
    });

    it("setSaveSlot updates the save slot", () => {
        const initial = gameReducer(undefined, { type: "@@INIT" });
        const next = gameReducer(initial, setSaveSlot("A"));
        expect(next.saveSlot).toBe("A");
    });

    describe("travel requests", () => {
        it("requestTravel records the destination", () => {
            const initial = gameReducer(undefined, { type: "@@INIT" });
            const toBiome = gameReducer(initial, requestTravel("forest"));
            expect(toBiome.travelRequest).toBe("forest");

            const toTown = gameReducer(initial, requestTravel("town"));
            expect(toTown.travelRequest).toBe("town");
        });

        it("requestTravel refuses a locked biome and keeps an open one (#1155)", () => {
            const initial = gameReducer(undefined, { type: "@@INIT" });
            expect(gameReducer(initial, requestTravel("desert")).travelRequest).toBeNull();
            const opened = { ...initial, unlockedBiomes: ["forest", "desert"] as BiomeId[] };
            expect(gameReducer(opened, requestTravel("desert")).travelRequest).toBe("desert");
            expect(gameReducer(opened, requestTravel("tundra")).travelRequest).toBeNull();
        });

        it("clearTravelRequest nulls it back out", () => {
            const withRequest = {
                ...gameReducer(undefined, { type: "@@INIT" }),
                travelRequest: "forest" as const,
            };
            const cleared = gameReducer(withRequest, clearTravelRequest());
            expect(cleared.travelRequest).toBeNull();
        });

        it("loadGame resets a captured travel request to null so a stale request cannot fire on load", () => {
            const initial = gameReducer(undefined, { type: "@@INIT" });
            const legacySave = { ...initial, travelRequest: "tundra" } as Record<string, unknown>;

            const next = gameReducer(
                initial,
                loadGame(legacySave as Parameters<typeof loadGame>[0])
            );
            expect(next.travelRequest).toBeNull();
        });
    });

    describe("debug spawn requests (#623)", () => {
        it("requestDebugSpawn records the species and miniboss flag; clear nulls it", () => {
            const initial = gameReducer(undefined, { type: "@@INIT" });
            expect(initial.debugSpawnRequest).toBeNull();

            const requested = gameReducer(initial, requestDebugSpawn("satyr", true));
            expect(requested.debugSpawnRequest).toEqual({ id: "satyr", miniboss: true });

            const cleared = gameReducer(requested, clearDebugSpawnRequest());
            expect(cleared.debugSpawnRequest).toBeNull();
        });

        it("loadGame drops a captured request so it cannot spawn on load", () => {
            const initial = gameReducer(undefined, { type: "@@INIT" });
            const save = {
                ...initial,
                debugSpawnRequest: { id: "imp", miniboss: false },
            } as Record<string, unknown>;

            const next = gameReducer(initial, loadGame(save as Parameters<typeof loadGame>[0]));
            expect(next.debugSpawnRequest).toBeNull();
        });
    });

    describe("player bane mirror", () => {
        const poison = { kind: "poison" as const, durationMs: 8000, expiresAt: 9000 };

        it("starts empty and mirrors whatever list it is given", () => {
            const initial = gameReducer(undefined, { type: "@@INIT" });
            expect(initial.playerBanes).toEqual([]);

            const next = gameReducer(initial, setPlayerBanes([poison]));
            expect(next.playerBanes).toEqual([poison]);
            expect(gameReducer(next, setPlayerBanes([])).playerBanes).toEqual([]);
        });

        it("loadGame resets it — banes belong to the run that applied them", () => {
            const initial = gameReducer(undefined, { type: "@@INIT" });
            const save = { ...initial, playerBanes: [poison] };

            const next = gameReducer(initial, loadGame(save));
            expect(next.playerBanes).toEqual([]);
        });
    });

    it("setCurrentArea and setPlayerPosition update navigation state", () => {
        const initial = gameReducer(undefined, { type: "@@INIT" });
        const moved = gameReducer(
            gameReducer(initial, setCurrentArea("dungeon")),
            setPlayerPosition({ x: 42, y: 84 })
        );
        expect(moved.currentArea).toBe("dungeon");
        expect(moved.playerPosition).toEqual({ x: 42, y: 84 });
    });

    it("buyLoot moves item from loot pool to inventory and deducts coins", () => {
        const initial = gameReducer(undefined, { type: "@@INIT" });
        const item = makeItem({ cost: 100 });
        const stateWithLoot = { ...initial, loot: [item] };

        const next = gameReducer(stateWithLoot, buyLoot(item));
        expect(next.loot).toEqual([]);
        expect(next.inventory).toContainEqual(item);
        expect(next.coins).toBe(initial.coins - 100);
        expect(next.selected).toBeNull();
    });

    it("sellLoot moves item from inventory back to loot pool and refunds 1/3 cost", () => {
        const initial = gameReducer(undefined, { type: "@@INIT" });
        const item = makeItem({ cost: 30 });
        const stateWithItem = { ...initial, inventory: [item] };

        const next = gameReducer(stateWithItem, sellLoot(item));
        expect(next.inventory).toEqual([]);
        expect(next.loot).toContainEqual(item);
        // Sold gear also enters the Merchant's buyable gear stock.
        expect(next.merchant.gearStock).toContainEqual(item);
        expect(next.coins).toBe(initial.coins + Math.round(30 / 3));
        expect(next.selected).toBeNull();
    });

    describe("components", () => {
        it("addComponent creates a stack of quantity 1 for a new type", () => {
            const initial = gameReducer(undefined, { type: "@@INIT" });
            const next = gameReducer(initial, addComponent("scrap"));
            expect(next.components).toHaveLength(1);
            expect(next.components[0]).toMatchObject({ type: "scrap", quantity: 1 });
            expect(typeof next.components[0]!.id).toBe("string");
        });

        it("addComponent stacks onto an existing non-full stack of the same type", () => {
            const initial = gameReducer(undefined, { type: "@@INIT" });
            const once = gameReducer(initial, addComponent("scrap"));
            const twice = gameReducer(once, addComponent("scrap"));
            expect(twice.components).toHaveLength(1);
            expect(twice.components[0]!.quantity).toBe(2);
        });

        it("addComponent keeps different types in separate stacks", () => {
            const initial = gameReducer(undefined, { type: "@@INIT" });
            const withScrap = gameReducer(initial, addComponent("scrap"));
            const withCloth = gameReducer(withScrap, addComponent("cloth"));
            expect(withCloth.components).toHaveLength(2);
            expect(withCloth.components.map((s) => s.type)).toEqual(["scrap", "cloth"]);
        });

        it("addComponent overflows into a new stack once a stack hits stackMax", () => {
            const initial = gameReducer(undefined, { type: "@@INIT" });
            const max = COMPONENT_DEFS.ichor.stackMax;
            let state = initial;
            for (let i = 0; i < max + 1; i++) {
                state = gameReducer(state, addComponent("ichor"));
            }
            expect(state.components).toHaveLength(2);
            expect(state.components[0]!.quantity).toBe(max);
            expect(state.components[1]!.quantity).toBe(1);
        });

        it("addComponent ignores unknown component types", () => {
            const initial = gameReducer(undefined, { type: "@@INIT" });
            // Simulate a stray/corrupt loot name with no COMPONENT_DEFS entry.
            const next = gameReducer(initial, addComponent("bogus" as "scrap"));
            expect(next.components).toEqual([]);
        });

        it("sellComponent decrements the stack and credits sellValue × count", () => {
            const initial = gameReducer(undefined, { type: "@@INIT" });
            const stack = { id: "stack-1", type: "cloth" as const, quantity: 5 };
            const stateWithStack = { ...initial, components: [stack] };

            const next = gameReducer(stateWithStack, sellComponent("stack-1", 3));
            expect(next.components[0]!.quantity).toBe(2);
            expect(next.coins).toBe(initial.coins + COMPONENT_DEFS.cloth.sellValue * 3);
            // Selling raises the Merchant's stock for the type by the count sold.
            expect(next.merchant.partsDelta.cloth).toBe(3);
        });

        it("sellComponent removes the stack when it reaches zero", () => {
            const initial = gameReducer(undefined, { type: "@@INIT" });
            const stack = { id: "stack-1", type: "scrap" as const, quantity: 2 };
            const stateWithStack = { ...initial, components: [stack] };

            const next = gameReducer(stateWithStack, sellComponent("stack-1", 2));
            expect(next.components).toEqual([]);
            expect(next.coins).toBe(initial.coins + COMPONENT_DEFS.scrap.sellValue * 2);
        });

        it("sellComponent clamps count to the stack quantity", () => {
            const initial = gameReducer(undefined, { type: "@@INIT" });
            const stack = { id: "stack-1", type: "scrap" as const, quantity: 3 };
            const stateWithStack = { ...initial, components: [stack] };

            const next = gameReducer(stateWithStack, sellComponent("stack-1", 99));
            expect(next.components).toEqual([]);
            expect(next.coins).toBe(initial.coins + COMPONENT_DEFS.scrap.sellValue * 3);
        });

        it("sellComponentStack sells the whole stack and credits the total", () => {
            const initial = gameReducer(undefined, { type: "@@INIT" });
            const stack = { id: "stack-1", type: "ichor" as const, quantity: 4 };
            const stateWithStack = { ...initial, components: [stack] };

            const next = gameReducer(stateWithStack, sellComponentStack("stack-1"));
            expect(next.components).toEqual([]);
            expect(next.coins).toBe(initial.coins + COMPONENT_DEFS.ichor.sellValue * 4);
            expect(next.merchant.partsDelta.ichor).toBe(4);
        });

        it("buyComponent deducts the price, adds a stack, and removes one from shop stock", () => {
            const initial = gameReducer(undefined, { type: "@@INIT" });
            const stateWithCoins = {
                ...initial,
                coins: 100,
                components: [],
                merchant: stockedMerchant(),
            };

            const next = gameReducer(stateWithCoins, buyComponent("scrap"));
            expect(next.coins).toBe(100 - componentBuyPrice("scrap"));
            expect(next.components).toHaveLength(1);
            expect(next.components[0]).toMatchObject({ type: "scrap", quantity: 1 });
            // Buying decrements the shop's net stock delta for the type.
            expect(next.merchant.partsDelta.scrap).toBe(49);
        });

        it("buyComponent stacks onto an existing non-full stack of the same type", () => {
            const initial = gameReducer(undefined, { type: "@@INIT" });
            const stack = { id: "stack-1", type: "scrap" as const, quantity: 5 };
            const stateWithStack = {
                ...initial,
                coins: 100,
                components: [stack],
                merchant: stockedMerchant(),
            };

            const next = gameReducer(stateWithStack, buyComponent("scrap"));
            expect(next.components).toHaveLength(1);
            expect(next.components[0]!.quantity).toBe(6);
            expect(next.coins).toBe(100 - componentBuyPrice("scrap"));
        });

        it("buyComponent refuses monster parts — they are hunt-only (#630)", () => {
            const initial = gameReducer(undefined, { type: "@@INIT" });
            const state = {
                ...initial,
                coins: 10000,
                components: [],
                merchant: { ...stockedMerchant(), partsDelta: { "troll-hide": 50 } },
            };
            const next = gameReducer(state, buyComponent("troll-hide"));
            expect(next.coins).toBe(10000);
            expect(next.components).toEqual([]);
        });

        it("sells a monster part stack at its sell value", () => {
            const initial = gameReducer(undefined, { type: "@@INIT" });
            const stack = { id: "stack-1", type: "dino-scale" as const, quantity: 3 };
            const next = gameReducer(
                { ...initial, components: [stack] },
                sellComponent("stack-1", 2)
            );
            expect(next.coins).toBe(initial.coins + COMPONENT_DEFS["dino-scale"].sellValue * 2);
            expect(next.components[0]!.quantity).toBe(1);
        });

        it("picks up a monster part into its own stack", () => {
            const initial = gameReducer(undefined, { type: "@@INIT" });
            const next = gameReducer({ ...initial, components: [] }, addComponent("spore-cap"));
            expect(next.components).toMatchObject([{ type: "spore-cap", quantity: 1 }]);
        });

        it("loadGame keeps saved monster-part stacks", () => {
            const initial = gameReducer(undefined, { type: "@@INIT" });
            const components = [{ id: "s", type: "gel-core" as const, quantity: 7 }];
            const next = gameReducer(initial, loadGame({ components }));
            expect(next.components).toEqual(components);
        });

        it("buyComponent refuses the purchase when coins are insufficient", () => {
            const initial = gameReducer(undefined, { type: "@@INIT" });
            const stateBroke = {
                ...initial,
                coins: 5,
                components: [],
                merchant: stockedMerchant(),
            };

            // ichor costs 8 * 3 = 24, well over the 5 coins on hand.
            const next = gameReducer(stateBroke, buyComponent("ichor"));
            expect(next.coins).toBe(5);
            expect(next.components).toEqual([]);
            // Stock is untouched when the purchase is refused.
            expect(next.merchant.partsDelta.ichor).toBe(50);
        });

        it("buyComponent refuses the purchase when the shop is out of stock", () => {
            const initial = gameReducer(undefined, { type: "@@INIT" });
            // Cancel out the window's base roll so scrap is at zero stock.
            const base = merchantPartsBase(STOCKED_WINDOW, "scrap");
            const stateSoldOut = {
                ...initial,
                coins: 100,
                components: [],
                merchant: {
                    mode: "buy" as const,
                    partsWindow: STOCKED_WINDOW,
                    partsDelta: { scrap: -base },
                    specialsBought: [],
                    gearStock: [],
                },
            };

            const next = gameReducer(stateSoldOut, buyComponent("scrap"));
            expect(next.coins).toBe(100);
            expect(next.components).toEqual([]);
        });

        it("buyComponent ignores unknown component types", () => {
            const initial = gameReducer(undefined, { type: "@@INIT" });
            const stateWithCoins = {
                ...initial,
                coins: 100,
                components: [],
                merchant: stockedMerchant(),
            };

            const next = gameReducer(stateWithCoins, buyComponent("bogus" as "scrap"));
            expect(next.coins).toBe(100);
            expect(next.components).toEqual([]);
        });
    });

    describe("blacksmith crafting", () => {
        // A recipe every crafting test works against, taken from the real catalog
        // so the tests break if its materials change rather than drifting from it.
        const RECIPE_ID = "scrappers-blade";
        const recipe = recipeById(RECIPE_ID)!;

        // State holding exactly `multiplier` × the recipe's materials, in one
        // stack per type, plus enough coins. `multiplier` 1 is the exact cost.
        const stocked = (multiplier = 1, coins = 999) => {
            const initial = gameReducer(undefined, { type: "@@INIT" });
            return {
                ...initial,
                coins,
                components: Object.entries(recipe.materials).map(([type, count], i) => ({
                    id: `stack-${i}`,
                    type: type as "scrap",
                    quantity: count * multiplier,
                })),
            };
        };

        it("seeds a new character with the starter recipes", () => {
            const state = gameReducer(undefined, { type: "@@INIT" });
            expect(state.recipes).toEqual(INITIAL_RECIPES);
        });

        it("componentTotal sums a type across every stack of it", () => {
            const components = [
                { id: "a", type: "scrap" as const, quantity: 99 },
                { id: "b", type: "scrap" as const, quantity: 4 },
                { id: "c", type: "cloth" as const, quantity: 7 },
            ];
            expect(componentTotal(components, "scrap")).toBe(103);
            expect(componentTotal(components, "cloth")).toBe(7);
            expect(componentTotal(components, "ichor")).toBe(0);
        });

        it("missingMaterials reports only the shortfall", () => {
            const short = gameReducer(stocked(1), sellComponent("stack-0", 5));
            expect(missingMaterials(short.components, recipe)).toEqual({ scrap: 5 });
            expect(missingMaterials(stocked(1).components, recipe)).toEqual({});
        });

        it("craftItem consumes the materials and coins and adds the item", () => {
            const before = stocked(2);
            const next = gameReducer(before, craftItem(RECIPE_ID));

            expect(next.coins).toBe(before.coins - recipe.coins);
            expect(next.inventory).toHaveLength(1);
            expect(next.inventory[0]).toMatchObject({
                name: recipe.result.name,
                category: recipe.result.category,
                set: recipe.result.set,
                cost: recipe.result.cost,
            });
            // One recipe's worth spent, one left.
            for (const [type, count] of Object.entries(recipe.materials)) {
                expect(componentTotal(next.components, type as "scrap")).toBe(count);
            }
        });

        it("craftItem gives each craft a distinct id so copies don't collide", () => {
            const once = gameReducer(stocked(2), craftItem(RECIPE_ID));
            const twice = gameReducer(once, craftItem(RECIPE_ID));
            expect(twice.inventory).toHaveLength(2);
            expect(twice.inventory[0]!.id).not.toBe(twice.inventory[1]!.id);
        });

        it("craftItem drains partial stacks before breaking into a full one", () => {
            const base = stocked(1);
            const [first] = Object.entries(recipe.materials) as Array<["scrap", number]>;
            const [type, count] = first!;
            // Same total, split into a small partial stack and a larger one.
            const split = {
                ...base,
                components: [
                    { id: "partial", type, quantity: 2 },
                    { id: "full", type, quantity: count - 2 },
                    ...base.components.filter((s) => s.type !== type),
                ],
            };
            const next = gameReducer(split, craftItem(RECIPE_ID));
            // Both stacks of that type are spent exactly, so neither survives.
            expect(next.components.some((s) => s.type === type)).toBe(false);
        });

        it("craftItem is a no-op when materials are short", () => {
            const short = gameReducer(stocked(1), sellComponent("stack-0", 1));
            const next = gameReducer(short, craftItem(RECIPE_ID));
            expect(next.inventory).toEqual([]);
            expect(next.coins).toBe(short.coins);
            expect(next.components).toEqual(short.components);
        });

        it("craftItem is a no-op when coins are short, leaving materials intact", () => {
            const poor = stocked(1, recipe.coins - 1);
            const next = gameReducer(poor, craftItem(RECIPE_ID));
            expect(next.inventory).toEqual([]);
            expect(next.coins).toBe(poor.coins);
            expect(next.components).toEqual(poor.components);
        });

        it("craftItem refuses a recipe the player has not learnt", () => {
            const unlearnt = { ...stocked(1), recipes: [] };
            const next = gameReducer(unlearnt, craftItem(RECIPE_ID));
            expect(next.inventory).toEqual([]);
            expect(next.components).toEqual(unlearnt.components);
        });

        it("craftItem ignores an unknown recipe id", () => {
            const before = stocked(1);
            const next = gameReducer(before, craftItem("no-such-recipe"));
            expect(next.inventory).toEqual([]);
            expect(next.coins).toBe(before.coins);
        });

        describe("buySchematic", () => {
            const WINDOW = 20_000;
            const [onSale] = schematicStock(WINDOW);
            const price = schematicPrice(recipeById(onSale!)!);
            const notOnSale = RECIPES.find(
                (r) => !INITIAL_RECIPES.includes(r.id) && !schematicStock(WINDOW).includes(r.id)
            )!.id;

            it("learns a stocked schematic and charges its price", () => {
                const before = stocked(1, price);
                const next = gameReducer(before, buySchematic(onSale!, WINDOW));
                expect(next.recipes).toEqual([...before.recipes, onSale]);
                expect(next.coins).toBe(0);
            });

            it("refuses one not on sale this window, already known, or unaffordable", () => {
                const rich = stocked(1, 9999);
                expect(gameReducer(rich, buySchematic(notOnSale, WINDOW))).toEqual(rich);
                const known = gameReducer(rich, learnRecipe(onSale!));
                expect(gameReducer(known, buySchematic(onSale!, WINDOW))).toEqual(known);
                const poor = stocked(1, price - 1);
                expect(gameReducer(poor, buySchematic(onSale!, WINDOW))).toEqual(poor);
            });
        });

        describe("learnSchematic", () => {
            const ID = "frostfang-blade";
            const holding = (count: number, area = "town") => ({
                ...stocked(1),
                currentArea: area,
                schematics: { [ID]: count },
            });

            it("consumes one held schematic and learns its recipe", () => {
                const before = holding(2);
                const next = gameReducer(before, learnSchematic(ID));
                expect(next.recipes).toEqual([...before.recipes, ID]);
                expect(next.schematics).toEqual({ [ID]: 1 });
                const last = gameReducer(holding(1), learnSchematic(ID));
                expect(last.schematics).toEqual({});
            });

            it("learns outside town too", () => {
                const next = gameReducer(holding(1, "forest"), learnSchematic(ID));
                expect(next.recipes).toContain(ID);
                expect(next.schematics).toEqual({});
            });

            it("refuses unheld, already known or unknown ids", () => {
                const none = holding(0);
                expect(gameReducer(none, learnSchematic(ID))).toEqual(none);
                const known = gameReducer(holding(1), learnRecipe(ID));
                expect(gameReducer(known, learnSchematic(ID))).toEqual(known);
                const before = holding(1);
                expect(gameReducer(before, learnSchematic("no-such-recipe"))).toEqual(before);
            });
        });

        describe("addSchematic / sellSchematic", () => {
            const ID = "frostfang-blade";

            it("adds a held schematic, ignoring unknown ids", () => {
                const before = stocked(1);
                const once = gameReducer(before, addSchematic(ID));
                expect(gameReducer(once, addSchematic(ID)).schematics).toEqual({ [ID]: 2 });
                expect(gameReducer(before, addSchematic("nope"))).toEqual(before);
            });

            it("sells one in town for its sell value", () => {
                const before = { ...stocked(1, 0), schematics: { [ID]: 1 } };
                const next = gameReducer(before, sellSchematic(ID));
                expect(next.schematics).toEqual({});
                expect(next.coins).toBe(schematicSellValue(recipeById(ID)!));
            });

            it("refuses to sell outside town or when none is held", () => {
                const away = { ...stocked(1, 0), currentArea: "forest", schematics: { [ID]: 1 } };
                expect(gameReducer(away, sellSchematic(ID))).toEqual(away);
                const none = stocked(1, 0);
                expect(gameReducer(none, sellSchematic(ID))).toEqual(none);
            });
        });

        it("learnRecipe adds an unlearnt recipe once and ignores unknown ids", () => {
            const before = stocked(1);
            const learnt = gameReducer(before, learnRecipe("frostfang-blade"));
            expect(learnt.recipes).toEqual([...before.recipes, "frostfang-blade"]);
            expect(gameReducer(learnt, learnRecipe("frostfang-blade")).recipes).toEqual(
                learnt.recipes
            );
            expect(gameReducer(learnt, learnRecipe("no-such-recipe")).recipes).toEqual(
                learnt.recipes
            );
        });

        describe("special items", () => {
            // Scrapper's Blade rolls attack_power and critical_chance, so the Void
            // Pearl (critical_chance) merges and the Frost Shard (defence) appends.
            const pearl = specialById("void-pearl") as SlottableSpecial;
            const shard = specialById("frost-shard") as SlottableSpecial;
            const withSpecials = (specials: Record<string, number>, multiplier = 1) => ({
                ...stocked(multiplier),
                specials,
            });

            it("addSpecial counts owned specials and ignores unknown ids", () => {
                const once = gameReducer(stocked(1), addSpecial("void-pearl"));
                const twice = gameReducer(once, addSpecial("void-pearl"));
                expect(twice.specials).toEqual({ "void-pearl": 2 });
                expect(gameReducer(twice, addSpecial("bogus")).specials).toEqual(twice.specials);
            });

            it("consumes the special and merges its bonus into an existing stat", () => {
                const next = gameReducer(
                    withSpecials({ "void-pearl": 1 }),
                    craftItem(RECIPE_ID, "void-pearl")
                );
                expect(next.specials).toEqual({});
                const crit = next.inventory[0]!.stats.filter((s) => s.name === pearl.bonus.name);
                const base = recipe.result.stats.find((s) => s.name === pearl.bonus.name)!;
                expect(crit).toHaveLength(1);
                expect(crit[0]!.value).toBe(base.value + pearl.bonus.value);
            });

            it("appends a bonus stat the recipe does not roll", () => {
                const next = gameReducer(
                    withSpecials({ "frost-shard": 2 }),
                    craftItem(RECIPE_ID, "frost-shard")
                );
                expect(next.specials).toEqual({ "frost-shard": 1 });
                expect(next.inventory[0]!.stats).toHaveLength(recipe.result.stats.length + 1);
                expect(next.inventory[0]!.stats.at(-1)).toMatchObject(shard.bonus);
            });

            it("adds the special's worth to the crafted item's cost", () => {
                const next = gameReducer(
                    withSpecials({ "void-pearl": 1 }),
                    craftItem(RECIPE_ID, "void-pearl")
                );
                expect(next.inventory[0]!.cost).toBe(recipe.result.cost + pearl.cost);
            });

            it("refuses the whole craft when the special is not owned", () => {
                const before = withSpecials({});
                const next = gameReducer(before, craftItem(RECIPE_ID, "void-pearl"));
                expect(next.inventory).toEqual([]);
                expect(next.coins).toBe(before.coins);
                expect(next.components).toEqual(before.components);
            });

            it("refuses an unknown special id", () => {
                const before = withSpecials({ bogus: 1 });
                const next = gameReducer(before, craftItem(RECIPE_ID, "bogus"));
                expect(next.inventory).toEqual([]);
                expect(next.specials).toEqual({ bogus: 1 });
            });

            it("keeps the special when the craft is refused for materials", () => {
                const short = {
                    ...gameReducer(stocked(1), sellComponent("stack-0", 1)),
                    specials: { "void-pearl": 1 },
                };
                const next = gameReducer(short, craftItem(RECIPE_ID, "void-pearl"));
                expect(next.inventory).toEqual([]);
                expect(next.specials).toEqual({ "void-pearl": 1 });
            });

            it("refuses a special with no bonus (Soul Prism is not a Blacksmith modifier)", () => {
                const before = withSpecials({ "soul-prism": 1 });
                expect(gameReducer(before, craftItem(RECIPE_ID, "soul-prism"))).toEqual(before);
            });
        });
    });

    describe("merchant shop", () => {
        it("refreshMerchant wipes the parts delta only when the window changes", () => {
            const initial = gameReducer(undefined, { type: "@@INIT" });
            const seeded = {
                ...initial,
                merchant: {
                    mode: "buy" as const,
                    partsWindow: STOCKED_WINDOW,
                    partsDelta: { scrap: 4 },
                    specialsBought: [],
                    gearStock: [],
                },
            };

            // Same window: the run's sold/bought counts survive.
            const same = gameReducer(seeded, refreshMerchant(STOCKED_WINDOW));
            expect(same.merchant.partsDelta.scrap).toBe(4);

            // New window: stock rolls over, forgetting the counts.
            const rolled = gameReducer(seeded, refreshMerchant(STOCKED_WINDOW + 1));
            expect(rolled.merchant.partsWindow).toBe(STOCKED_WINDOW + 1);
            expect(rolled.merchant.partsDelta).toEqual({});
        });

        it("buyGear moves sold gear back into the inventory for the sell refund", () => {
            const initial = gameReducer(undefined, { type: "@@INIT" });
            const item = makeItem({ id: "buyback", cost: 30 });
            const seeded = {
                ...initial,
                coins: 100,
                inventory: [],
                loot: [item],
                merchant: { ...initial.merchant, gearStock: [item] },
            };

            const next = gameReducer(seeded, buyGear(item));
            expect(next.inventory).toContainEqual(item);
            // No margin: buy-back price equals the sell refund, round(cost / 3).
            expect(next.coins).toBe(100 - Math.round(30 / 3));
            expect(next.merchant.gearStock).toEqual([]);
            // Kept in sync with the armory loot pool sellLoot pushed it into.
            expect(next.loot).toEqual([]);
        });

        it("buyGear ignores gear that is not in the shop's stock", () => {
            const initial = gameReducer(undefined, { type: "@@INIT" });
            const item = makeItem({ id: "not-here", cost: 30 });
            const seeded = { ...initial, coins: 100, inventory: [] };

            const next = gameReducer(seeded, buyGear(item));
            expect(next.inventory).toEqual([]);
            expect(next.coins).toBe(100);
        });

        it("buyGear refuses when the player cannot afford the refund price", () => {
            const initial = gameReducer(undefined, { type: "@@INIT" });
            const item = makeItem({ id: "pricey", cost: 300 }); // refund 100
            const seeded = {
                ...initial,
                coins: 50,
                inventory: [],
                merchant: { ...initial.merchant, gearStock: [item] },
            };

            const next = gameReducer(seeded, buyGear(item));
            expect(next.inventory).toEqual([]);
            expect(next.coins).toBe(50);
            expect(next.merchant.gearStock).toContainEqual(item);
        });

        it("loadGame resets the merchant to fresh, ephemeral stock", () => {
            const initial = gameReducer(undefined, { type: "@@INIT" });
            const item = makeItem({ id: "stale" });
            const withStock = {
                ...initial,
                merchant: {
                    mode: "sell" as const,
                    partsWindow: 42,
                    partsDelta: { scrap: 9 },
                    specialsBought: ["void-pearl"],
                    gearStock: [item],
                },
            };

            const next = gameReducer(withStock, loadGame(withStock));
            expect(next.merchant.mode).toBe("buy");
            expect(next.merchant.partsDelta).toEqual({});
            expect(next.merchant.specialsBought).toEqual([]);
            expect(next.merchant.gearStock).toEqual([]);
        });

        it("setMerchantMode switches the shop side", () => {
            const initial = gameReducer(undefined, { type: "@@INIT" });
            expect(initial.merchant.mode).toBe("buy");
            const selling = gameReducer(initial, setMerchantMode("sell"));
            expect(selling.merchant.mode).toBe("sell");
            expect(gameReducer(selling, setMerchantMode("buy")).merchant.mode).toBe("buy");
        });
    });

    describe("loadGame migration", () => {
        it("wipes legacy crafting-category items from inventory and keeps gear", () => {
            const initial = gameReducer(undefined, { type: "@@INIT" });
            const gear = makeItem({ id: "gear-1", category: "weapon" });
            const legacyComponent = makeItem({
                id: "legacy-1",
                category: "crafting",
                set: "crafting",
                name: "scrap",
            });
            const legacySave = {
                ...initial,
                inventory: [gear, legacyComponent],
            } as unknown as Parameters<typeof loadGame>[0];

            const next = gameReducer(initial, loadGame(legacySave));
            expect(next.inventory).toEqual([gear]);
            expect(next.components).toEqual([]);
        });

        it("defaults a missing components slice to an empty array", () => {
            const initial = gameReducer(undefined, { type: "@@INIT" });
            const legacySave = { ...initial } as Record<string, unknown>;
            delete legacySave.components;

            const next = gameReducer(
                initial,
                loadGame(legacySave as Parameters<typeof loadGame>[0])
            );
            expect(next.components).toEqual([]);
        });

        it("defaults a missing specials slice to none owned", () => {
            const initial = gameReducer(undefined, { type: "@@INIT" });
            const legacySave = { ...initial } as Record<string, unknown>;
            delete legacySave.specials;

            const next = gameReducer(
                initial,
                loadGame(legacySave as Parameters<typeof loadGame>[0])
            );
            expect(next.specials).toEqual({});
        });

        it("defaults missing schematics to none and drops bad entries", () => {
            const initial = gameReducer(undefined, { type: "@@INIT" });
            const legacySave = { ...initial } as Record<string, unknown>;
            delete legacySave.schematics;
            const load = (save: Record<string, unknown>) =>
                gameReducer(initial, loadGame(save as Parameters<typeof loadGame>[0]));
            expect(load(legacySave).schematics).toEqual({});
            const bad = { ...initial, schematics: { "frostfang-blade": 2, nope: 1, x: -1 } };
            expect(load(bad).schematics).toEqual({ "frostfang-blade": 2 });
        });

        it("seeds the starter recipes into a save written before the Blacksmith", () => {
            const initial = gameReducer(undefined, { type: "@@INIT" });
            const legacySave = { ...initial } as Record<string, unknown>;
            delete legacySave.recipes;

            const next = gameReducer(
                initial,
                loadGame(legacySave as Parameters<typeof loadGame>[0])
            );
            expect(next.recipes).toEqual(INITIAL_RECIPES);
        });

        it("keeps the recipes a save already carries", () => {
            const initial = gameReducer(undefined, { type: "@@INIT" });
            const save = { ...initial, recipes: ["ichorbound-amulet"] };

            const next = gameReducer(initial, loadGame(save));
            expect(next.recipes).toEqual(["ichorbound-amulet"]);
        });

        it("drops the legacy wave counter and kill-count fields", () => {
            const initial = gameReducer(undefined, { type: "@@INIT" });
            const legacySave = {
                ...initial,
                wave: 12,
                enemiesRemaining: 7,
                bossActive: true,
            } as Record<string, unknown>;

            const next = gameReducer(
                initial,
                loadGame(legacySave as Parameters<typeof loadGame>[0])
            );

            expect(next).not.toHaveProperty("wave");
            expect(next).not.toHaveProperty("enemiesRemaining");
            expect(next).not.toHaveProperty("bossActive");
        });
    });

    describe("gear stat application", () => {
        // Regression: equip/unequip used to add the raw pool roll straight to
        // base_stats instead of the converted magnitude the tooltip advertises.
        // attack_speed is a delay in seconds (Player.attack -> delay: v * 1000), so a
        // +30 roll pushed a 1s cooldown to 31s -- gear made the player slower.
        const geared = (stats: LootItem["stats"]) => makeItem({ stats });

        const seeded = () =>
            gameReducer(
                gameReducer(undefined, { type: "@@INIT" }),
                setBaseStats({
                    attack_power: 50,
                    attack_speed: 1,
                    health_max: 1300,
                } as never)
            );

        it("applies the converted magnitude, not the raw roll", () => {
            const item = geared([{ id: "s1", name: "attack_power", value: 30 }]);
            const next = gameReducer(seeded(), equipLoot(item));
            expect(next.base_stats.attack_power).toBe(65); // 50 + 30/2
        });

        it("makes attack_speed faster, never slower", () => {
            const item = geared([{ id: "s1", name: "attack_speed", value: 30 }]);
            const before = seeded();
            const next = gameReducer(before, equipLoot(item));
            expect(next.base_stats.attack_speed as number).toBeLessThan(
                before.base_stats.attack_speed as number
            );
            expect(next.base_stats.attack_speed).toBeCloseTo(0.98, 5);
        });

        it("unequipping restores the original stats exactly", () => {
            const item = geared([
                { id: "s1", name: "attack_speed", value: 30 },
                { id: "s2", name: "health_max", value: 30 },
            ]);
            const before = seeded();
            const equipped = gameReducer(before, equipLoot(item));
            expect(equipped.base_stats.health_max).toBe(1420); // 1300 + 30*4

            const restored = gameReducer(equipped, unequipLoot(item));
            expect(restored.base_stats.health_max).toBe(before.base_stats.health_max);
            expect(restored.base_stats.attack_speed).toBeCloseTo(
                before.base_stats.attack_speed as number,
                5
            );
        });

        it("keeps stats in sync with base_stats", () => {
            const item = geared([{ id: "s1", name: "attack_power", value: 30 }]);
            const next = gameReducer(seeded(), equipLoot(item));
            expect(next.stats.attack_power).toBe(next.base_stats.attack_power);
        });
    });
});

describe("grantStarterItems", () => {
    it("replaces the purse, parts and specials with the starter kit", () => {
        const before = {
            ...gameReducer(undefined, { type: "@@INIT" }),
            coins: 5,
            components: [{ id: "old", type: "scrap" as const, quantity: 3 }],
            specials: { "void-pearl": 1 },
        };

        const state = gameReducer(before, grantStarterItems());

        expect(state.coins).toBe(STARTER_ITEMS.coins);
        for (const type of Object.keys(COMPONENT_DEFS) as (keyof typeof COMPONENT_DEFS)[]) {
            expect(componentTotal(state.components, type)).toBe(STARTER_ITEMS.componentsEach);
            // Stacks respect each part's stackMax.
            for (const stack of state.components.filter((s) => s.type === type)) {
                expect(stack.quantity).toBeLessThanOrEqual(COMPONENT_DEFS[type].stackMax);
            }
        }
        expect(state.specials).toEqual(
            Object.fromEntries(SPECIAL_ITEMS.map((s) => [s.id, STARTER_ITEMS.specialsEach]))
        );
        expect(state.schematics).toEqual(starterSchematics());
    });
});

describe("starterSchematics", () => {
    it("holds one each of STARTER_ITEMS.schematics unknown recipes", () => {
        const held = starterSchematics();
        const ids = Object.keys(held);
        expect(ids).toHaveLength(STARTER_ITEMS.schematics);
        expect(Object.values(held).every((n) => n === 1)).toBe(true);
        for (const id of ids) {
            expect(recipeById(id)).toBeDefined();
            expect(INITIAL_RECIPES).not.toContain(id);
        }
    });
});

describe("starterScrolls", () => {
    it("covers merge, upgrade and off-class states for the class", () => {
        // Mage kit: Fireball, Frostbolt, …; Blood Furnace (dark) is the first
        // base-school spell outside the Mage's schools (ascended spells never qualify).
        expect(starterScrolls("Mage")).toEqual({
            Fireball: { 1: 3, 2: 1 },
            Frostbolt: { 1: 1, 3: 1 },
            EarthShield: { 1: 1 },
            ManaShield: { 1: 1 },
            Invocation: { 1: 1 },
            Absolution: { 1: 1 },
            BloodFurnace: { 1: 2 },
            Doom: { 1: 1 },
            Rewind: { 1: 1 },
            Harmony: { 1: 1 },
            SecondDawn: { 1: 1 },
            SearingRay: { 1: 1 },
            Entangle: { 1: 1 },
            Eruption: { 1: 1 },
            Undertow: { 1: 1 },
            ForkedBolt: { 1: 1 },
            GlassSpire: { 1: 1 },
            GraniteSigil: { 1: 1 },
            Miasma: { 1: 1 },
            Immolate: { 1: 1 },
            Petrify: { 1: 1 },
            RimeAegis: { 1: 1 },
            RaiseThrall: { 1: 1 },
            RaiseUndead: { 1: 1 },
            SanguinePact: { 1: 1 },
            Shatter: { 1: 1 },
            Veilstep: { 1: 1 },
            Verdict: { 1: 1 },
        });
    });

    it.each(Object.keys(CLASS_KITS) as PlayerName[])(
        "never uses an ascended-school spell as the 2x off-class example for %s",
        (character) => {
            const doubled = Object.entries(starterScrolls(character)).filter(
                ([, levels]) => levels?.[1] === 2
            );
            for (const [spell] of doubled) {
                expect(ASCENDED_SCHOOLS).not.toContain(SPELL_DEFS[spell as SpellType].school);
            }
        }
    );

    it.each(Object.keys(CLASS_KITS) as PlayerName[])(
        "grants one L1 scroll of every scroll-only base-school spell to %s, keeping existing entries",
        (character) => {
            const kits = new Set(Object.values(CLASS_KITS).flat());
            const own = starterScrolls(character);
            const scrollOnly = SPELL_TYPES.filter(
                (s) =>
                    !ASCENDED_SCHOOLS.some((school) => school === SPELL_DEFS[s].school) &&
                    !kits.has(s)
            );
            expect(scrollOnly).toContain("RaiseUndead");
            for (const spell of scrollOnly) expect(own[spell]).toEqual({ 1: 1 });
            // Kit grants are untouched by the rule.
            expect(own[STARTING_SPELL[character]]).toEqual({ 1: 3, 2: 1 });
        }
    );

    it.each(Object.keys(CLASS_KITS) as PlayerName[])(
        "grants at least one L1 scroll of every kit spell %s doesn't start with",
        (character) => {
            const own = starterScrolls(character);
            for (const spell of CLASS_KITS[character]) {
                if (spell === STARTING_SPELL[character]) continue;
                expect(own[spell]?.[1]).toBeGreaterThanOrEqual(1);
            }
        }
    );

    it("grants none without a class", () => {
        expect(starterScrolls(null)).toEqual({});
    });

    it.each(Object.keys(CLASS_KITS) as PlayerName[])(
        "grants one L1 Verdict scroll to %s without requiring ascension",
        (character) => {
            const state = gameReducer(
                gameReducer(undefined, { type: "@@INIT" }),
                selectCharacter(character)
            );
            expect(gameReducer(state, grantStarterItems()).scrolls.Verdict).toEqual({ 1: 1 });
        }
    );

    it("grantStarterItems gives the current class's starter scrolls", () => {
        const mage = gameReducer(
            gameReducer(undefined, { type: "@@INIT" }),
            selectCharacter("Mage")
        );
        expect(gameReducer(mage, grantStarterItems()).scrolls).toEqual(starterScrolls("Mage"));
        expect(gameReducer(mage, grantStarterItems()).spellRecipes).toEqual(
            CLASS_KITS.Mage.slice(0, 2)
        );
    });
});

describe("abilities", () => {
    const init = () => gameReducer(undefined, { type: "@@INIT" });
    // A Mage with its whole kit learned at L1 and slotted in kit order (a new
    // Mage starts with only Fireball), standing in town.
    const mage = (overrides: Partial<GameState> = {}): GameState => ({
        ...gameReducer(init(), selectCharacter("Mage")),
        learnedSpells: Object.fromEntries(CLASS_KITS.Mage.map((spell) => [spell, 1])),
        abilityLoadout: [...CLASS_KITS.Mage],
        currentArea: "town",
        ...overrides,
    });
    const occultist = (overrides: Partial<GameState> = {}): GameState => ({
        ...gameReducer(init(), selectCharacter("Occultist")),
        ...overrides,
    });

    it("starts with no abilities and five empty active and passive slots", () => {
        const state = init();
        expect(state.learnedSpells).toEqual({});
        expect(state.scrolls).toEqual({});
        expect(state.abilityLoadout).toEqual([null, null, null, null, null]);
        expect(state.passiveLoadout).toEqual([null, null, null, null, null]);
    });

    describe("seed on selectCharacter", () => {
        it.each(Object.keys(CLASS_KITS) as PlayerName[])(
            "%s learns only its starting spell at L1, in the first slot",
            (character) => {
                const spell = STARTING_SPELL[character];
                expect(CLASS_KITS[character]).toContain(spell);
                const state = gameReducer(init(), selectCharacter(character));
                expect(state.learnedSpells).toEqual({ [spell]: 1 });
                expect(state.abilityLoadout).toEqual([
                    spell,
                    ...Array(ABILITY_SLOTS - 1).fill(null),
                ]);
                expect(state.passiveLoadout).toEqual(Array(ABILITY_SLOTS).fill(null));
                expect(state.scrolls).toEqual({});
            }
        );

        it("keeps loaded abilities when Load re-selects the same character", () => {
            const save = { ...mage(), learnedSpells: { Fireball: 3 as const } };
            const loaded = gameReducer(init(), loadGame(save));
            const next = gameReducer(loaded, selectCharacter("Mage"));
            expect(next.learnedSpells).toEqual({ Fireball: 3 });
        });
    });

    it("keeps an existing Ranger's four learned spells and empty fifth slot on load", () => {
        const ranger = gameReducer(init(), selectCharacter("Ranger"));
        const oldKit = { SnareTrap: 1, Multishot: 1, AimedShot: 1, Focus: 1 } as const;
        const loadout: (SpellType | null)[] = [
            "SnareTrap",
            "Multishot",
            "AimedShot",
            "Focus",
            null,
        ];
        const save = { ...ranger, learnedSpells: oldKit, abilityLoadout: loadout };
        const loaded = gameReducer(gameReducer(init(), loadGame(save)), selectCharacter("Ranger"));
        expect(loaded.learnedSpells).toEqual(oldKit);
        expect(loaded.abilityLoadout).toEqual(loadout);
    });

    it("round-trips learned Summon Beast, scrolls, recipe and loadout unchanged", () => {
        const ranger = gameReducer(init(), selectCharacter("Ranger"));
        const played = {
            ...ranger,
            learnedSpells: { ...ranger.learnedSpells, SummonBeast: 3 as const },
            scrolls: { SummonBeast: { 2: 2, 3: 1 } },
            spellRecipes: ["SummonBeast" as const],
        };
        const save = JSON.parse(JSON.stringify(played)) as Parameters<typeof loadGame>[0];
        const loaded = gameReducer(init(), loadGame(save));
        expect(loaded.learnedSpells).toEqual(played.learnedSpells);
        expect(loaded.scrolls).toEqual(played.scrolls);
        expect(loaded.abilityLoadout).toEqual(played.abilityLoadout);
        expect(loaded.spellRecipes).toEqual(played.spellRecipes);
    });

    describe("readScroll", () => {
        it("learns an on-class spell, consumes the scroll and fills the first empty slot", () => {
            const before = occultist({
                learnedSpells: { Fireball: 1, Enfeeble: 1 },
                abilityLoadout: ["Fireball", null, "Enfeeble", null, null],
                scrolls: { SiphonSoul: { 2: 1 } },
            });
            const state = gameReducer(before, readScroll("SiphonSoul", 2));
            expect(state.learnedSpells.SiphonSoul).toBe(2);
            expect(state.scrolls).toEqual({});
            expect(state.abilityLoadout).toEqual([
                "Fireball",
                "SiphonSoul",
                "Enfeeble",
                null,
                null,
            ]);
        });

        it("auto-fills even outside town", () => {
            const before = occultist({
                currentArea: "forest",
                learnedSpells: {},
                abilityLoadout: [null, null, null, null, null],
                scrolls: { Frostbolt: { 1: 1 } },
            });
            const state = gameReducer(before, readScroll("Frostbolt", 1));
            expect(state.abilityLoadout[0]).toBe("Frostbolt");
        });

        it("upgrades a learned spell to a higher scroll level without moving it", () => {
            const before = mage({ scrolls: { Frostbolt: { 3: 2, 1: 4 } } });
            const state = gameReducer(before, readScroll("Frostbolt", 3));
            expect(state.learnedSpells.Frostbolt).toBe(3);
            expect(state.scrolls).toEqual({ Frostbolt: { 1: 4, 3: 1 } });
            expect(state.abilityLoadout).toEqual(before.abilityLoadout);
        });

        it("refuses a scroll at or below the spell's level", () => {
            const before = mage({
                learnedSpells: { ...mage().learnedSpells, Fireball: 2 },
                scrolls: { Fireball: { 1: 1, 2: 1 } },
            });
            expect(gameReducer(before, readScroll("Fireball", 2))).toEqual(before);
            expect(gameReducer(before, readScroll("Fireball", 1))).toEqual(before);
        });

        it("refuses a scroll outside the character's schools", () => {
            const before = mage({ scrolls: { Heal: { 1: 1 } } });
            expect(gameReducer(before, readScroll("Heal", 1))).toEqual(before);
        });

        it("learns another class's spell in a shared school", () => {
            // Whirlwind is a Warrior kit spell in arcane, a Mage school.
            const before = mage({ scrolls: { Whirlwind: { 1: 1 } } });
            expect(gameReducer(before, readScroll("Whirlwind", 1)).learnedSpells.Whirlwind).toBe(1);
        });

        it("refuses a scroll the player doesn't hold", () => {
            const before = mage({ learnedSpells: {}, scrolls: { Fireball: { 2: 1 } } });
            expect(gameReducer(before, readScroll("Fireball", 1))).toEqual(before);
        });

        it("refuses when no character is selected", () => {
            const before = { ...init(), scrolls: { Fireball: { 1: 1 } } };
            expect(gameReducer(before, readScroll("Fireball", 1))).toEqual(before);
        });
    });

    describe("addScroll", () => {
        it("adds one unread scroll at its level, keeping other levels and spells", () => {
            const before = mage({ scrolls: { Fireball: { 2: 1 } } });
            const once = gameReducer(before, addScroll("Fireball", 1));
            const twice = gameReducer(once, addScroll("Fireball", 1));
            expect(twice.scrolls).toEqual({ Fireball: { 1: 2, 2: 1 } });
            expect(gameReducer(twice, addScroll("Whirlwind", 1)).scrolls).toEqual({
                Fireball: { 1: 2, 2: 1 },
                Whirlwind: { 1: 1 },
            });
        });

        it("leaves learned spells and the loadout alone", () => {
            const before = mage();
            const state = gameReducer(before, addScroll("Smite", 1));
            expect(state.learnedSpells).toEqual(before.learnedSpells);
            expect(state.abilityLoadout).toEqual(before.abilityLoadout);
        });

        it("ignores unknown spells and levels", () => {
            const before = mage({ scrolls: { Fireball: { 1: 1 } } });
            const bogusSpell = addScroll("Bogus" as SpellType, 1);
            const bogusLevel = addScroll("Fireball", 4 as SpellLevel);
            expect(gameReducer(before, bogusSpell)).toEqual(before);
            expect(gameReducer(before, bogusLevel)).toEqual(before);
        });
    });

    describe("equipAbility", () => {
        it("puts a learned spell in an empty slot", () => {
            const before = mage({ abilityLoadout: ["Fireball", null, null, null, null] });
            const state = gameReducer(before, equipAbility(3, "Frostbolt"));
            expect(state.abilityLoadout).toEqual(["Fireball", null, null, "Frostbolt", null]);
        });

        it("swaps when the spell already sits in another slot", () => {
            const before = mage();
            const state = gameReducer(before, equipAbility(0, "ManaShield"));
            expect(state.abilityLoadout).toEqual([
                "ManaShield",
                "Frostbolt",
                "EarthShield",
                "Fireball",
                "Invocation",
            ]);
        });

        it("refuses a dormant spell (learned, school not available)", () => {
            const before = mage({ learnedSpells: { ...mage().learnedSpells, Heal: 1 } });
            expect(gameReducer(before, equipAbility(0, "Heal"))).toEqual(before);
        });

        it("moves a slotted spell into an empty slot, leaving its old slot empty", () => {
            const before = mage({ abilityLoadout: ["Fireball", null, null, null, null] });
            const state = gameReducer(before, equipAbility(4, "Fireball"));
            expect(state.abilityLoadout).toEqual([null, null, null, null, "Fireball"]);
        });

        it("leaves null, not undefined, when moving out of a short (legacy) loadout", () => {
            const before = mage({ abilityLoadout: ["Fireball", null, null] });
            const state = gameReducer(before, equipAbility(4, "Fireball"));
            expect(state.abilityLoadout[0]).toBeNull();
            expect(state.abilityLoadout[4]).toBe("Fireball");
        });

        it("empties a slot with null", () => {
            const state = gameReducer(mage(), equipAbility(1, null));
            expect(state.abilityLoadout[1]).toBeNull();
        });

        it("is refused outside town", () => {
            const before = mage({ currentArea: "forest" });
            expect(gameReducer(before, equipAbility(0, "ManaShield"))).toEqual(before);
            expect(gameReducer(before, equipAbility(0, null))).toEqual(before);
        });

        it("refuses an unlearned spell", () => {
            const before = mage({ learnedSpells: { Fireball: 1 } });
            expect(gameReducer(before, equipAbility(4, "Frostbolt"))).toEqual(before);
        });

        it("refuses an out-of-range slot", () => {
            const before = mage();
            expect(gameReducer(before, equipAbility(5, "Fireball"))).toEqual(before);
            expect(gameReducer(before, equipAbility(-1, null))).toEqual(before);
        });
    });

    describe("combineScrolls", () => {
        it("merges 3 of a level into 1 of the next, keeping any remainder", () => {
            const before = mage({ scrolls: { Fireball: { 1: 4, 2: 1 } } });
            const state = gameReducer(before, combineScrolls("Fireball", 1));
            expect(state.scrolls).toEqual({ Fireball: { 1: 1, 2: 2 } });
        });

        it("drops the emptied level and merges off-class scrolls too", () => {
            const before = mage({ scrolls: { Whirlwind: { 2: 3 } } });
            const state = gameReducer(before, combineScrolls("Whirlwind", 2));
            expect(state.scrolls).toEqual({ Whirlwind: { 3: 1 } });
        });

        it("does not touch learned spells", () => {
            const before = mage({
                learnedSpells: { Fireball: 1 },
                scrolls: { Fireball: { 1: 3 } },
            });
            expect(gameReducer(before, combineScrolls("Fireball", 1)).learnedSpells).toEqual({
                Fireball: 1,
            });
        });

        it("refuses fewer than 3, max level, unknown spells and outside town", () => {
            const before = mage({ scrolls: { Fireball: { 1: 2, 3: 5 } } });
            expect(gameReducer(before, combineScrolls("Fireball", 1))).toEqual(before);
            expect(gameReducer(before, combineScrolls("Fireball", 3))).toEqual(before);
            expect(gameReducer(before, combineScrolls("Nope" as SpellType, 1))).toEqual(before);
            const away = mage({ currentArea: "forest", scrolls: { Fireball: { 1: 3 } } });
            expect(gameReducer(away, combineScrolls("Fireball", 1))).toEqual(away);
        });
    });

    // Fireball's recipe: cloth 6, ichor 3, 25 coins, 1 Ember Core (placeholder
    // values — read from SPELL_RECIPES so tuning doesn't break these tests).
    const fireball = SPELL_RECIPES.Fireball;
    const stockedFor = (times: number) =>
        (Object.entries(fireball.materials) as [string, number][]).map(([type, n]) => ({
            id: type,
            type: type as "cloth",
            quantity: n * times,
        }));

    describe("combo-school recipes", () => {
        it.each(["flare", "holy"] as const)(
            "gates %s trade and craft until ascension, irrespective of school pairing",
            (school) => {
                // Temporary metadata stands in for future combo spells; no roster addition.
                const original = SPELL_DEFS.Fireball.school;
                SPELL_DEFS.Fireball.school = school;
                try {
                    const trade = mage({ scrolls: { Fireball: { 2: 2 } } });
                    const craft = mage({
                        spellRecipes: ["Fireball"],
                        scrolls: { Fireball: { 1: 1 } },
                        components: stockedFor(1),
                        specials: { [fireball.special]: 1 },
                        coins: fireball.coins + 5,
                    });
                    expect(gameReducer(trade, tradeScroll("Fireball", 2))).toEqual(trade);
                    expect(gameReducer(craft, craftSpell("Fireball"))).toEqual(craft);

                    // Warlock has neither flare nor holy: recipe access is ascension-only.
                    const ascension = { class: "warlock", second: "Occultist" } as const;
                    const traded = gameReducer({ ...trade, ascension }, tradeScroll("Fireball", 2));
                    expect(traded.scrolls).toEqual({ Fireball: { 2: 1 } });
                    expect(traded.spellRecipes).toEqual(["Fireball"]);
                    const crafted = gameReducer({ ...craft, ascension }, craftSpell("Fireball"));
                    expect(crafted.scrolls).toEqual({ Fireball: { 1: 2 } });
                    expect(crafted.components).toEqual([]);
                    expect(crafted.specials).toEqual({});
                    expect(crafted.coins).toBe(5);
                } finally {
                    SPELL_DEFS.Fireball.school = original;
                }
            }
        );
    });

    describe("setArcanumTab", () => {
        it("switches tabs, ignores unknown ones and resets to merge on load", () => {
            const craft = gameReducer(mage(), setArcanumTab("craft"));
            expect(craft.arcanumTab).toBe("craft");
            expect(gameReducer(craft, setArcanumTab("nope" as "craft")).arcanumTab).toBe("craft");
            expect(gameReducer(craft, setArcanumTab("attune")).arcanumTab).toBe("attune");
            expect(gameReducer(init(), loadGame(craft)).arcanumTab).toBe("merge");
        });
    });

    describe("tradeScroll", () => {
        it("consumes 1 scroll of any level and learns the recipe", () => {
            const before = mage({ scrolls: { Fireball: { 2: 2 } } });
            const state = gameReducer(before, tradeScroll("Fireball", 2));
            expect(state.scrolls).toEqual({ Fireball: { 2: 1 } });
            expect(state.spellRecipes).toEqual(["Fireball"]);
        });

        it("learns off-class recipes too", () => {
            const state = gameReducer(
                mage({ scrolls: { Whirlwind: { 1: 1 } } }),
                tradeScroll("Whirlwind", 1)
            );
            expect(state.spellRecipes).toEqual(["Whirlwind"]);
            expect(state.scrolls).toEqual({});
        });

        it("refuses a known recipe, a scroll not held, unknown spells and outside town", () => {
            const known = mage({ spellRecipes: ["Fireball"], scrolls: { Fireball: { 1: 1 } } });
            expect(gameReducer(known, tradeScroll("Fireball", 1))).toEqual(known);
            const none = mage({ scrolls: { Fireball: { 1: 1 } } });
            expect(gameReducer(none, tradeScroll("Fireball", 2))).toEqual(none);
            expect(gameReducer(none, tradeScroll("Nope" as SpellType, 1))).toEqual(none);
            const away = mage({ currentArea: "forest", scrolls: { Fireball: { 1: 1 } } });
            expect(gameReducer(away, tradeScroll("Fireball", 1))).toEqual(away);
        });
    });

    describe("craftSpell", () => {
        const ready = (overrides: Partial<GameState> = {}) =>
            mage({
                spellRecipes: ["Fireball"],
                components: stockedFor(1),
                specials: { [fireball.special]: 1 },
                coins: fireball.coins + 5,
                ...overrides,
            });

        it("consumes components, coins and the special, and adds 1 L1 scroll", () => {
            const state = gameReducer(
                ready({ scrolls: { Fireball: { 1: 1 } } }),
                craftSpell("Fireball")
            );
            expect(state.scrolls).toEqual({ Fireball: { 1: 2 } });
            expect(state.components).toEqual([]);
            expect(state.specials).toEqual({});
            expect(state.coins).toBe(5);
        });

        it("refuses an unlearnt recipe, short parts, special or coins, and outside town", () => {
            const cases = [
                ready({ spellRecipes: [] }),
                ready({ components: [] }),
                ready({ specials: {} }),
                ready({ coins: fireball.coins - 1 }),
                ready({ currentArea: "forest" }),
            ];
            for (const before of cases) {
                expect(gameReducer(before, craftSpell("Fireball"))).toEqual(before);
            }
        });
    });

    describe("craftSpecial", () => {
        const prism = SPECIAL_RECIPES["soul-prism"];
        // Exactly the recipe's specials, a spare Troll Heart, and 5 coins over.
        const ready = (overrides: Partial<GameState> = {}) =>
            mage({
                spellRecipes: [],
                specials: { ...prism.specials, "troll-heart": 1 },
                coins: prism.coins + 5,
                ...overrides,
            });

        it("consumes the specials and coins and adds 1 Soul Prism, no recipe needed", () => {
            const state = gameReducer(ready(), craftSpecial("soul-prism"));
            expect(state.specials).toEqual({ "troll-heart": 1, "soul-prism": 1 });
            expect(state.coins).toBe(5);
        });

        it("refuses short specials or coins, and outside town", () => {
            const cases = [
                ready({ specials: { ...prism.specials, "void-pearl": 4 } }),
                ready({ specials: { "ember-core": 5, "frost-shard": 5 } }),
                ready({ coins: prism.coins - 1 }),
                ready({ currentArea: "forest" }),
            ];
            for (const before of cases) {
                expect(gameReducer(before, craftSpecial("soul-prism"))).toEqual(before);
            }
        });
    });

    describe("dispelScroll", () => {
        const learnt = (overrides: Partial<GameState> = {}) =>
            mage({
                spellRecipes: ["Fireball"],
                components: [],
                specials: {},
                coins: SCROLL_DISPEL_COST,
                ...overrides,
            });

        it.each([
            [1, 1],
            [2, 3],
            [3, 9],
        ] as [SpellLevel, number][])(
            "returns L%i parts and specials ×%i for the flat fee",
            (level, times) => {
                const before = learnt({ scrolls: { Fireball: { [level]: 1 } } });
                const state = gameReducer(before, dispelScroll("Fireball", level));
                expect(state.scrolls).toEqual({});
                expect(state.coins).toBe(0);
                for (const [type, n] of Object.entries(fireball.materials)) {
                    expect(componentTotal(state.components, type as "cloth")).toBe(n * times);
                }
                expect(state.specials).toEqual({ [fireball.special]: times });
            }
        );

        it("refuses an unlearnt recipe, no scroll, short fee and outside town", () => {
            const cases = [
                learnt({ spellRecipes: [], scrolls: { Fireball: { 1: 1 } } }),
                learnt({ scrolls: {} }),
                learnt({ coins: SCROLL_DISPEL_COST - 1, scrolls: { Fireball: { 1: 1 } } }),
                learnt({ currentArea: "forest", scrolls: { Fireball: { 1: 1 } } }),
            ];
            for (const before of cases) {
                expect(gameReducer(before, dispelScroll("Fireball", 1))).toEqual(before);
            }
        });
    });

    describe("sellScroll", () => {
        it("adds the per-level sell value for each scroll sold", () => {
            const before = mage({ coins: 0, scrolls: { Fireball: { 2: 3 } } });
            const state = gameReducer(before, sellScroll("Fireball", 2, 2));
            expect(state.coins).toBe(SCROLL_SELL_VALUE[2] * 2);
            expect(state.scrolls).toEqual({ Fireball: { 2: 1 } });
        });

        it("clamps to the held count and removes emptied entries", () => {
            const before = mage({ coins: 5, scrolls: { Whirlwind: { 1: 2 } } });
            const state = gameReducer(before, sellScroll("Whirlwind", 1, 10));
            expect(state.coins).toBe(5 + SCROLL_SELL_VALUE[1] * 2);
            expect(state.scrolls).toEqual({});
        });

        it("ignores a non-positive count, a scroll not held, or a sale outside town", () => {
            const before = mage({ scrolls: { Fireball: { 1: 1 } } });
            expect(gameReducer(before, sellScroll("Fireball", 1, 0))).toEqual(before);
            const away = { ...before, currentArea: "forest" };
            expect(gameReducer(away, sellScroll("Fireball", 1, 1))).toEqual(away);
            expect(gameReducer(before, sellScroll("Fireball", 1, NaN))).toEqual(before);
            expect(gameReducer(before, sellScroll("Fireball", 3, 1))).toEqual(before);
        });
    });

    describe("loadGame migration", () => {
        const legacyFor = (character: PlayerName) => {
            const save = { ...init(), character } as Record<string, unknown>;
            delete save.learnedSpells;
            delete save.scrolls;
            delete save.abilityLoadout;
            delete save.passiveLoadout;
            delete save.spellRecipes;
            return save as Parameters<typeof loadGame>[0];
        };

        it.each(Object.keys(CLASS_KITS) as PlayerName[])(
            "seeds a legacy %s save exactly like a new character",
            (character) => {
                const loaded = gameReducer(init(), loadGame(legacyFor(character)));
                const fresh = gameReducer(init(), selectCharacter(character));
                expect(loaded.learnedSpells).toEqual(fresh.learnedSpells);
                expect(loaded.abilityLoadout).toEqual(fresh.abilityLoadout);
                expect(loaded.scrolls).toEqual({});
                expect(loaded.passiveLoadout).toEqual(Array(ABILITY_SLOTS).fill(null));
                expect(loaded.spellRecipes).toEqual([]);
            }
        );

        it("keeps known spell recipes and drops unknown or duplicate ids", () => {
            const save = {
                ...init(),
                character: "Mage",
                spellRecipes: ["Fireball", "Meteor", "Fireball", "Whirlwind", 3],
            } as unknown as Parameters<typeof loadGame>[0];
            const loaded = gameReducer(init(), loadGame(save));
            expect(loaded.spellRecipes).toEqual(["Fireball", "Whirlwind"]);
        });

        it("keeps an old Occultist's Fireball learned but unslots it (dormant)", () => {
            const save = {
                ...init(),
                character: "Occultist",
                learnedSpells: { Fireball: 2, SiphonSoul: 1 },
                abilityLoadout: ["Fireball", "SiphonSoul", null, null, null],
            } as unknown as Parameters<typeof loadGame>[0];
            const loaded = gameReducer(init(), loadGame(save));
            expect(loaded.learnedSpells).toEqual({ Fireball: 2, SiphonSoul: 1 });
            expect(loaded.abilityLoadout).toEqual([null, "SiphonSoul", null, null, null]);
        });

        it("loads a save with no character without throwing", () => {
            const save = { ...init() } as Record<string, unknown>;
            delete save.learnedSpells;
            delete save.abilityLoadout;
            const loaded = gameReducer(init(), loadGame(save as Parameters<typeof loadGame>[0]));
            expect(loaded.learnedSpells).toEqual({});
            expect(loaded.abilityLoadout).toEqual(Array(ABILITY_SLOTS).fill(null));
        });

        it("drops unknown spell ids, bad levels and counts, and normalises loadouts", () => {
            const save = {
                ...init(),
                character: "Mage",
                learnedSpells: { Fireball: 2, Meteor: 1, Frostbolt: 7 },
                scrolls: { Fireball: { 1: 2, 2: 0, 3: -1 }, Meteor: { 1: 1 }, Heal: "x" },
                abilityLoadout: ["Meteor", "Fireball", "Fireball", "Frostbolt"],
                passiveLoadout: ["Ghost", null],
            } as unknown as Parameters<typeof loadGame>[0];

            const loaded = gameReducer(init(), loadGame(save));
            expect(loaded.learnedSpells).toEqual({ Fireball: 2 });
            expect(loaded.scrolls).toEqual({ Fireball: { 1: 2 } });
            expect(loaded.abilityLoadout).toEqual([null, "Fireball", null, null, null]);
            expect(loaded.passiveLoadout).toEqual(Array(ABILITY_SLOTS).fill(null));
        });

        it("never throws on malformed abilities fields", () => {
            const save = {
                ...init(),
                character: "Warrior",
                learnedSpells: null,
                scrolls: [1, 2],
                abilityLoadout: "Whirlwind",
                passiveLoadout: 3,
            } as unknown as Parameters<typeof loadGame>[0];

            expect(() => gameReducer(init(), loadGame(save))).not.toThrow();
            const loaded = gameReducer(init(), loadGame(save));
            expect(loaded.scrolls).toEqual({});
            expect(loaded.abilityLoadout).toHaveLength(ABILITY_SLOTS);
        });

        it("round-trips abilities through a JSON save", () => {
            const played = gameReducer(
                gameReducer(
                    mage({ scrolls: { Fireball: { 3: 1, 2: 2 } }, spellRecipes: ["Heal"] }),
                    readScroll("Fireball", 3)
                ),
                equipAbility(4, "Fireball")
            );
            const save = JSON.parse(JSON.stringify(played)) as Parameters<typeof loadGame>[0];
            const loaded = gameReducer(init(), loadGame(save));

            expect(loaded.learnedSpells).toEqual(played.learnedSpells);
            expect(loaded.scrolls).toEqual({ Fireball: { 2: 2 } });
            expect(loaded.abilityLoadout).toEqual(played.abilityLoadout);
            expect(loaded.passiveLoadout).toEqual(played.passiveLoadout);
            expect(loaded.spellRecipes).toEqual(["Heal"]);
        });
    });
});

describe("ascension", () => {
    // Ascension state (docs/specs/ascension.md, build step 5): the `ascension` save
    // field, the ascend reducer's guards, derived schools/resource and dormancy.

    const init = () => gameReducer(undefined, { type: "@@INIT" });

    const atLevel = (currentLevel: number) => ({ xpRemaining: 0, toNextLevel: 0, currentLevel });

    // A level-50 Warrior in town whose Player has seeded its stats.
    const warrior = (overrides: Partial<GameState> = {}): GameState => ({
        ...gameReducer(init(), selectCharacter("Warrior")),
        currentArea: "town",
        level: atLevel(50),
        base_stats: { attack_power: 50, resource_type: "Rage", range: 40 } as PlayerStats,
        stats: { attack_power: 50, resource_type: "Rage", range: 40 } as PlayerStats,
        ...overrides,
    });

    describe("ascend", () => {
        it("starts not ascended", () => {
            expect(init().ascension).toBeNull();
            expect(warrior().ascension).toBeNull();
        });

        it("locks in the second class and its ascended class at level 50", () => {
            const state = gameReducer(warrior(), ascend("Cleric"));
            expect(state.ascension).toEqual({ class: "paladin", second: "Cleric" });
            // `character` stays the base class.
            expect(state.character).toBe("Warrior");
        });

        it("allows the character's own class as the second (pure path)", () => {
            expect(gameReducer(warrior(), ascend("Warrior")).ascension).toEqual({
                class: "knight",
                second: "Warrior",
            });
        });

        it("refuses below level 50", () => {
            expect(
                gameReducer(warrior({ level: atLevel(49) }), ascend("Cleric")).ascension
            ).toBeNull();
        });

        it("refuses when already ascended", () => {
            const once = gameReducer(warrior(), ascend("Cleric"));
            expect(gameReducer(once, ascend("Mage")).ascension).toEqual({
                class: "paladin",
                second: "Cleric",
            });
        });

        it("refuses without a character", () => {
            expect(
                gameReducer({ ...init(), level: atLevel(50) }, ascend("Cleric")).ascension
            ).toBeNull();
        });

        it("refuses an unknown second class", () => {
            const bad = "Bard" as Parameters<typeof ascend>[0];
            expect(gameReducer(warrior(), ascend(bad)).ascension).toBeNull();
        });

        it("preserves other stats and fixes the ascended resource and range", () => {
            // Warrior × Mage = Enchanter, a Mana class.
            const state = gameReducer(warrior(), ascend("Mage"));
            expect(state.base_stats).toEqual({
                attack_power: 50,
                resource_type: "Mana",
                range: 80,
            });
            expect(state.stats).toEqual({ attack_power: 50, resource_type: "Mana", range: 80 });
        });

        it.each([
            ["Warrior", "Ranger", 40, 120],
            ["Ranger", "Warrior", 120, 120],
            ["Occultist", "Ranger", 80, 40],
            ["Ranger", "Occultist", 120, 40],
            ["Cleric", "Cleric", 40, 80],
            ["Mage", "Warrior", 80, 80],
            ["Warrior", "Mage", 40, 80],
        ] as const)(
            "%s + %s replaces inherited %i with %i px",
            (character, second, range, expected) => {
                const before = warrior({
                    character,
                    base_stats: { attack_power: 50, range },
                    stats: { attack_power: 70, range },
                });
                const state = gameReducer(before, ascend(second));
                expect(state.base_stats.range).toBe(expected);
                expect(state.stats.range).toBe(expected);
                expect(state.base_stats.attack_power).toBe(50);
                expect(state.stats.attack_power).toBe(70);
            }
        );

        it("leaves unseeded stats empty (the Player seeds the ascended resource)", () => {
            const state = gameReducer(
                warrior({ base_stats: {} as PlayerStats, stats: {} as PlayerStats }),
                ascend("Mage")
            );
            expect(state.base_stats).toEqual({});
            expect(state.stats).toEqual({});
        });

        it("unslots dormant spells but keeps them learned", () => {
            // An Occultist with Fireball (fire) slotted — not an Occultist school.
            // Necromancer (occultist × occultist) has no fire either.
            const occultist: GameState = {
                ...gameReducer(init(), selectCharacter("Occultist")),
                level: atLevel(50),
                learnedSpells: { Fireball: 2, SiphonSoul: 1 },
                abilityLoadout: ["Fireball", "SiphonSoul", null, null, null],
            };
            const state = gameReducer(occultist, ascend("Occultist"));
            expect(state.ascension?.class).toBe("necromancer");
            expect(state.abilityLoadout).toEqual([null, "SiphonSoul", null, null, null]);
            expect(state.learnedSpells).toEqual({ Fireball: 2, SiphonSoul: 1 });
        });

        it("a new character starts not ascended", () => {
            const ascended = gameReducer(warrior(), ascend("Cleric"));
            expect(gameReducer(ascended, selectCharacter("Mage")).ascension).toBeNull();
            // Re-selecting the same character (loading a save) keeps it.
            expect(gameReducer(ascended, selectCharacter("Warrior")).ascension).not.toBeNull();
        });
    });

    describe("godModeAscend", () => {
        it("skips the level gate", () => {
            const state = gameReducer(warrior({ level: atLevel(1) }), godModeAscend("Ranger"));
            expect(state.ascension).toEqual({ class: "warden", second: "Ranger" });
        });

        it("still refuses without a character or when already ascended", () => {
            expect(gameReducer(init(), godModeAscend("Ranger")).ascension).toBeNull();
            const once = gameReducer(warrior(), godModeAscend("Ranger"));
            expect(gameReducer(once, godModeAscend("Mage")).ascension?.class).toBe("warden");
        });
    });

    describe("schools follow ascension", () => {
        it("a Warrior ascended to Paladin can read Heal and slot it", () => {
            const base = warrior({ scrolls: { Heal: { 1: 1 } } });
            // Not before ascending: light isn't a Warrior school.
            expect(gameReducer(base, readScroll("Heal", 1)).learnedSpells.Heal).toBeUndefined();

            const paladin = gameReducer(base, ascend("Cleric"));
            const read = gameReducer(paladin, readScroll("Heal", 1));
            expect(read.learnedSpells.Heal).toBe(1);
            const slotted = gameReducer(
                { ...read, abilityLoadout: [null, null, null, null, null] },
                equipAbility(0, "Heal")
            );
            expect(slotted.abilityLoadout[0]).toBe("Heal");
        });
    });

    describe("ascension save migration", () => {
        it("an old save without the field loads not ascended", () => {
            const { ascension: _omitted, ...legacy } = warrior();
            expect(gameReducer(init(), loadGame(legacy)).ascension).toBeNull();
        });

        it("round-trips a valid ascension and keeps its resource", () => {
            const saved = gameReducer(warrior(), ascend("Cleric"));
            const loaded = gameReducer(init(), loadGame(JSON.parse(JSON.stringify(saved))));
            expect(loaded.ascension).toEqual({ class: "paladin", second: "Cleric" });
            expect(loaded.stats.resource_type).toBe("Mana");
        });

        it("loads slotted spells of ascended schools", () => {
            const saved = {
                ...warrior(),
                ascension: { class: "paladin" as const, second: "Cleric" as const },
                learnedSpells: { Heal: 1 as const },
                abilityLoadout: ["Heal" as const, null, null, null, null],
            };
            expect(gameReducer(init(), loadGame(saved)).abilityLoadout[0]).toBe("Heal");
        });

        it("unslots dormant spells of a lost school on load", () => {
            const saved = {
                ...warrior(),
                learnedSpells: { Heal: 1 as const },
                abilityLoadout: ["Heal" as const, null, null, null, null],
            };
            const loaded = gameReducer(init(), loadGame(saved));
            expect(loaded.abilityLoadout[0]).toBeNull();
            expect(loaded.learnedSpells.Heal).toBe(1);
        });

        it.each([
            ["warden", "Ranger", "Energy", 120],
            ["paladin", "Cleric", "Mana", 40],
        ] as const)(
            "re-applies %s's resource and range to a save's stats",
            (className, second, resource, range) => {
                const saved = {
                    ...warrior(),
                    ascension: { class: className, second },
                };
                const loaded = gameReducer(init(), loadGame(saved));
                expect(loaded.base_stats.resource_type).toBe(resource);
                expect(loaded.stats.resource_type).toBe(resource);
                expect(loaded.base_stats.range).toBe(range);
                expect(loaded.stats.range).toBe(range);
                expect(saved.base_stats.range).toBe(40);
                // The save's own objects are not mutated.
                expect(saved.base_stats.resource_type).toBe("Rage");
            }
        );

        it.each([
            ["missing", undefined],
            ["null", null],
            ["a string", "paladin"],
            ["an unknown class", { class: "dragoon", second: "Cleric" }],
            ["a kebab-case class", { class: "death-knight", second: "Occultist" }],
            ["an unknown second", { class: "paladin", second: "Bard" }],
            ["a class that isn't base × second", { class: "wizard", second: "Mage" }],
        ])("%s loads as null", (_label, field) => {
            expect(migrateAscension("Warrior", field)).toBeNull();
            const loaded = gameReducer(
                init(),
                loadGame({ ...warrior(), ascension: field } as unknown as Partial<GameState>)
            );
            expect(loaded.ascension).toBeNull();
        });

        it("needs a known character", () => {
            expect(migrateAscension(null, { class: "paladin", second: "Cleric" })).toBeNull();
        });
    });

    // The altar's pick (step 6): a transient request, not an ascension.
    describe("trial request", () => {
        it("records the pick without ascending, and clears", () => {
            const requested = gameReducer(warrior(), requestTrial("Mage"));
            expect(requested.trialRequest).toBe("Mage");
            expect(requested.ascension).toBeNull();
            expect(gameReducer(requested, clearTrialRequest()).trialRequest).toBeNull();
        });

        it("ignores an unknown class", () => {
            const bad = "Bard" as Parameters<typeof requestTrial>[0];
            expect(gameReducer(warrior(), requestTrial(bad)).trialRequest).toBeNull();
        });

        it("is not restored from a save", () => {
            const saved = { ...warrior(), trialRequest: "Mage" } as GameState;
            expect(gameReducer(init(), loadGame(saved)).trialRequest).toBeNull();
        });
    });

    describe("loadout in the trial", () => {
        it("cannot change outside town (currentArea 'trial')", () => {
            const state = warrior({ currentArea: "trial" });
            const next = gameReducer(state, equipAbility(0, null));
            expect(next.abilityLoadout).toEqual(state.abilityLoadout);
        });
    });

    // Respec (step 7b; maintainer change 2026-10-15): 1000 coins + 1 Soul Prism at
    // the altar, applied instantly, no trial.
    describe("respecAscension", () => {
        // An ascended Warrior (Paladin) in town who can pay for one respec.
        const paladin = (overrides: Partial<GameState> = {}): GameState => ({
            ...gameReducer(warrior(), ascend("Cleric")),
            coins: 1500,
            specials: { "soul-prism": 2, "ember-core": 1 },
            ...overrides,
        });

        it("deducts the coins and a Soul Prism and applies the new class at once", () => {
            const state = gameReducer(paladin(), respecAscension("Mage"));
            expect(state.ascension).toEqual({ class: "enchanter", second: "Mage" });
            expect(state.coins).toBe(500);
            expect(state.specials).toEqual({ "soul-prism": 1, "ember-core": 1 });
            expect(state.character).toBe("Warrior");
        });

        it("drops the Soul Prism entry when the last one is spent", () => {
            const state = gameReducer(
                paladin({ coins: 1000, specials: { "soul-prism": 1 } }),
                respecAscension("Ranger")
            );
            expect(state.ascension?.class).toBe("warden");
            expect(state.coins).toBe(0);
            expect(state.specials).toEqual({});
        });

        it("re-syncs the ascended resource and range like ascend", () => {
            // Paladin (Mana) -> Warden (Energy).
            const state = gameReducer(paladin(), respecAscension("Ranger"));
            expect(state.base_stats.resource_type).toBe("Energy");
            expect(state.stats.resource_type).toBe("Energy");
            expect(state.base_stats.range).toBe(120);
            expect(state.stats.range).toBe(120);
        });

        it("unslots spells dormant under the new schools but keeps them learned", () => {
            // Heal (light) is a Paladin school; Knight (warrior × warrior) has no light.
            const state = gameReducer(
                paladin({
                    learnedSpells: { Heal: 2, Whirlwind: 1 },
                    abilityLoadout: ["Heal", "Whirlwind", null, null, null],
                }),
                respecAscension("Warrior")
            );
            expect(state.ascension?.class).toBe("knight");
            expect(state.abilityLoadout).toEqual([null, "Whirlwind", null, null, null]);
            expect(state.learnedSpells).toEqual({ Heal: 2, Whirlwind: 1 });
        });

        const refused: Array<[string, () => GameState, Parameters<typeof respecAscension>[0]]> = [
            ["not ascended", () => warrior({ coins: 1500, specials: { "soul-prism": 1 } }), "Mage"],
            ["the same second class", () => paladin(), "Cleric"],
            ["short on coins", () => paladin({ coins: 999 }), "Mage"],
            ["without a Soul Prism", () => paladin({ specials: { "ember-core": 5 } }), "Mage"],
            ["outside town", () => paladin({ currentArea: "forest" }), "Mage"],
            ["in the trial arena", () => paladin({ currentArea: "trial" }), "Mage"],
            ["an unknown second class", () => paladin(), "Bard" as PlayerName],
        ];

        it.each(refused)("is refused %s, leaving state untouched", (_label, make, second) => {
            const before = make();
            const after = gameReducer(before, respecAscension(second));
            expect(after.ascension).toEqual(before.ascension);
            expect(after.coins).toBe(before.coins);
            expect(after.specials).toEqual(before.specials);
            expect(after.abilityLoadout).toEqual(before.abilityLoadout);
        });
    });
});

describe("playerStacks", () => {
    const initial = () => gameReducer(undefined, { type: "@@INIT" });

    it("starts empty and mirrors the stack list, clearing at 0", () => {
        expect(initial().playerStacks).toEqual([]);
        let state = gameReducer(initial(), setPlayerStacks([{ passive: "Devotion", stacks: 2 }]));
        expect(state.playerStacks).toEqual([{ passive: "Devotion", stacks: 2 }]);
        state = gameReducer(state, setPlayerStacks([]));
        expect(state.playerStacks).toEqual([]);
    });
});

describe("bestiary", () => {
    const initial = () => gameReducer(undefined, { type: "@@INIT" });

    describe("bestiary slice (#636)", () => {
        it("starts empty", () => {
            expect(initial().bestiary).toEqual({});
        });

        it("recordKill counts kills per species", () => {
            let state = gameReducer(initial(), recordKill("orc"));
            state = gameReducer(state, recordKill("orc"));
            state = gameReducer(state, recordKill("boar"));
            expect(state.bestiary).toEqual({
                orc: { kills: 2, seenDrops: [] },
                boar: { kills: 1, seenDrops: [] },
            });
        });

        it("recordKill counts a miniboss as its own entry", () => {
            const state = gameReducer(initial(), recordKill("miniboss:orc"));
            expect(state.bestiary).toEqual({ "miniboss:orc": { kills: 1, seenDrops: [] } });
        });

        it("recordKill ignores a key that is not a species", () => {
            expect(gameReducer(initial(), recordKill("ascension-boss")).bestiary).toEqual({});
        });

        it("recordDrop records each drop once, in first-seen order", () => {
            let state = gameReducer(initial(), recordKill("orc"));
            state = gameReducer(state, recordDrop("orc", "orc-tooth"));
            state = gameReducer(state, recordDrop("orc", "coin"));
            state = gameReducer(state, recordDrop("orc", "orc-tooth"));
            expect(state.bestiary.orc).toEqual({ kills: 1, seenDrops: ["orc-tooth", "coin"] });
        });

        it("recordDrop ignores an unknown species", () => {
            expect(gameReducer(initial(), recordDrop("dragon", "coin")).bestiary).toEqual({});
        });

        it("loadGame defaults a save without a bestiary to empty", () => {
            const loaded = gameReducer(
                gameReducer(initial(), recordKill("orc")),
                loadGame({ coins: 5 })
            );
            expect(loaded.bestiary).toEqual({});
        });

        it("loadGame keeps a saved bestiary", () => {
            const bestiary = { troll: { kills: 4, seenDrops: ["troll-hide"] } };
            expect(gameReducer(initial(), loadGame({ bestiary })).bestiary).toEqual(bestiary);
        });
    });
});

describe("godModeLearnAllPassives", () => {
    const character = () => gameReducer(undefined, selectCharacter("Warrior"));

    it("learns every passive once, keeping already-learned order first", () => {
        const first = PASSIVE_TYPES[3]!;
        const state = gameReducer(
            { ...character(), learnedPassives: [first] },
            godModeLearnAllPassives()
        );
        expect(state.learnedPassives[0]).toBe(first);
        expect(new Set(state.learnedPassives)).toEqual(new Set(PASSIVE_TYPES));
        expect(state.learnedPassives).toHaveLength(PASSIVE_TYPES.length);
        expect(gameReducer(state, godModeLearnAllPassives())).toBe(state);
    });

    it("does nothing without a character", () => {
        expect(gameReducer(undefined, godModeLearnAllPassives()).learnedPassives).toEqual([]);
    });
});

describe("level", () => {
    const character = () => gameReducer(undefined, selectCharacter("Warrior"));

    describe("godModeSetLevel", () => {
        it("sets matching level and total XP and preserves them on save/load", () => {
            const state = gameReducer(character(), godModeSetLevel(50));
            expect(state.level).toEqual({
                currentLevel: 50,
                xpRemaining: 0,
                toNextLevel: xpForLevel(50),
            });
            expect(state.xp).toBe(xpToReachLevel(50));
            const loaded = gameReducer(undefined, loadGame(state));
            expect(loaded.xp).toBe(state.xp);
            expect(loaded.level).toEqual(state.level);
        });

        it("can lower level and resets progress toward the next level", () => {
            const high = gameReducer(character(), godModeSetLevel(100));
            const low = gameReducer(high, godModeSetLevel(1));
            expect(low.xp).toBe(0);
            expect(low.level).toEqual({ currentLevel: 1, xpRemaining: 0, toNextLevel: 11 });
        });

        it.each([
            [-5, 1],
            [101, MAX_PLAYER_LEVEL],
            [50.9, 50],
        ])("normalizes %s to level %s", (input, expected) => {
            const state = gameReducer(character(), godModeSetLevel(input));
            expect(state.level.currentLevel).toBe(expected);
            expect(state.xp).toBe(xpToReachLevel(expected));
        });

        it.each([NaN, Infinity, -Infinity])("ignores non-finite input %s", (input) => {
            const before = character();
            expect(gameReducer(before, godModeSetLevel(input))).toBe(before);
        });

        it("does nothing without a selected character", () => {
            const before = gameReducer(undefined, { type: "@@INIT" });
            expect(gameReducer(before, godModeSetLevel(50))).toBe(before);
        });
    });
});
