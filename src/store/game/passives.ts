import { createAction, PayloadAction } from "@reduxjs/toolkit";
import {
    specialById,
    isSlottableSpecial,
    ABILITY_SLOTS,
    SCROLL_SELL_VALUE,
    SCROLL_DISPEL_COST,
    PASSIVE_DEFS,
    PASSIVE_SELL_VALUE,
    PASSIVE_DISPEL_RETURN,
    PASSIVE_ATTUNE_COST,
    isPassiveType,
} from "@/types/game";
import type { ComponentType, PassiveType } from "@/types/game";
import type { SchoolType } from "@/config/classes";
import { firstOpenPassiveSlot, hasPassiveSchool, unlockedPassiveSlots } from "@/lib/passiveStatus";
import { attuneOutcome, attuneStatus } from "@/lib/passiveAttune";
import { nextPassivePity } from "@/lib/passiveDrops";
import { isBaseSchool, isValidOffer, nextSealPity, sealOffer } from "@/lib/sealedScrolls";
import type { SpellType } from "@entities/Spells/AssignSpell";
import {
    rollSealOffer,
    rollPassiveDispelSpecials,
    giveScroll,
    takeSeals,
    takePassiveScrolls,
    stackComponent,
} from "./state";
import type { GameState } from "./state";
import type { ActionReducerMapBuilder } from "@reduxjs/toolkit";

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

export const addPassivesCases = (builder: ActionReducerMapBuilder<GameState>): void => {
    builder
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
        );
};
