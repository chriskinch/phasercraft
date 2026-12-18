import { createAction, PayloadAction } from "@reduxjs/toolkit";
import {
    ABILITY_SLOTS,
    SCROLL_SELL_VALUE,
    SCROLL_MERGE_COUNT,
    SCROLL_DISPEL_COST,
    SPELL_RECIPES,
} from "@/types/game";
import type { ComponentType, SpellLevel } from "@/types/game";
import { canLearn, isKnownSpell } from "@/lib/classKits";
import { craftStatus, dispelStatus, dispelYield, tradeStatus } from "@/lib/spellCraft";
import type { SpellType } from "@entities/Spells/AssignSpell";
import { isSpellLevel, giveScroll, takeScrolls, stackComponent, consumeComponent } from "./state";
import type { GameState } from "./state";
import type { ActionReducerMapBuilder } from "@reduxjs/toolkit";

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

// Break 1 scroll of a learnt recipe into its components + special (×3 per level
// above L1) for a flat coin fee.
export const dispelScroll = createAction(
    "DISPEL_SCROLL",
    (spell: SpellType, level: SpellLevel) => ({
        payload: { spell, level },
    })
);

export const addScrollsCases = (builder: ActionReducerMapBuilder<GameState>): void => {
    builder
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
        );
};
