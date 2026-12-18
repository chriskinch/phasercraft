import { createAction, PayloadAction } from "@reduxjs/toolkit";
import remove from "lodash/remove";
import {
    COMPONENT_DEFS,
    isMonsterPart,
    schematicPrice,
    schematicSellValue,
    schematicStock,
    componentBuyPrice,
    merchantPartsBase,
    merchantSpecialStock,
    specialBuyPrice,
    recipeById,
    specialById,
    isSlottableSpecial,
    isSpecialCraftId,
    SPECIAL_RECIPES,
    SPECIAL_ITEMS,
} from "@/types/game";
import type { LootItem, ComponentType, SpecialCraftId } from "@/types/game";
import { CLASS_KITS, isKnownClass } from "@/lib/classKits";
import { specialCraftStatus } from "@/lib/spellCraft";
import { afterRestock, freshArmoryRestock, restockCost } from "@/lib/armoryRestock";
import {
    ARCANUM_TABS,
    starterScrolls,
    takeSchematic,
    STARTER_ITEMS,
    starterSchematics,
    stackComponent,
    consumeComponent,
    craftedItem,
    missingMaterials,
} from "./state";
import type { MerchantMode, ArcanumTab, GameState } from "./state";
import type { ActionReducerMapBuilder } from "@reduxjs/toolkit";

export const addCoins = createAction("ADD_COIN", (value: number) => ({
    payload: { value },
}));

export const setCoins = createAction("SET_COINS", (value: number) => ({
    payload: { value },
}));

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

// Pay for an armory restock at `now` (ms since epoch). Does nothing if the
// player can't afford it; the caller restocks only when coins went down.
export const payArmoryRestock = createAction("PAY_ARMORY_RESTOCK", (now: number) => ({
    payload: { now },
}));

export const buyLoot = createAction("BUY_LOOT", (loot: LootItem) => ({
    payload: { loot },
}));

export const sellLoot = createAction("SELL_LOOT", (loot: LootItem) => ({
    payload: { loot },
}));

// Craft 1 special item (Soul Prism) from SPECIAL_RECIPES: town only,
// all-or-nothing, no recipe to learn.
export const craftSpecial = createAction("CRAFT_SPECIAL", (id: SpecialCraftId) => ({
    payload: { id },
}));

export const addEconomyCases = (builder: ActionReducerMapBuilder<GameState>): void => {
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
        .addCase(buyLoot, (state, action: PayloadAction<{ loot: LootItem }>) => {
            const { loot } = action.payload;
            remove(state.loot, (l) => l.id === loot.id);
            state.inventory.push(loot);
            state.coins -= loot.cost;
            state.selected = null;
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
        .addCase(sellLoot, (state, action: PayloadAction<{ loot: LootItem }>) => {
            const { loot } = action.payload;
            remove(state.inventory, (l) => l.id === loot.id);
            state.loot.push(loot);
            // Sold gear becomes buyable back from the Merchant for the rest of the
            // session (gear stock is not tied to the parts restock window).
            state.merchant.gearStock.push(loot);
            state.coins += Math.round(loot.cost / 3);
            state.selected = null;
        });
};
