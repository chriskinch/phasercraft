import {
    PASSIVE_ATTUNE_COST,
    PASSIVE_DEFS,
    PASSIVE_TYPES,
    SPECIAL_ITEMS,
    SPELL_DEFS,
    isPassiveType,
    isSlottableSpecial,
} from "@/types/game";
import type { PassiveType } from "@/types/game";
import type { AnySchool, SchoolType } from "@/config/classes";
import { schoolLabel } from "@/config/classes";
import type { ActionStatus } from "./spellCraft";

// Phaser-free rules for Arcanum Attune (#901, docs/specs/passives.md → Legendary
// chase): 1 epic passive scroll + PASSIVE_ATTUNE_COST.specials specials + coins
// → 1 random legendary of the epic's school, preferring legendaries the player
// hasn't learned. Off-school epics attune too. The `attunePassiveScroll`
// reducer gates on `attuneStatus` and picks with `attuneOutcome`, so the
// Arcanum's button and the "you will attune" list can't disagree with it.

// The school an epic attunes into; null for any other tier.
export const attuneSchool = (id: PassiveType): SchoolType | null => {
    const def = PASSIVE_DEFS[id];
    return def.tier === "epic" ? def.school : null;
};

// The held epic scrolls the picker lists: the character's schools first, in
// its school order, then off-school ones; catalogue order within a school.
export const attuneEpics = (
    passiveScrolls: Partial<Record<PassiveType, number>>,
    schools: readonly AnySchool[]
): PassiveType[] => {
    const rank = (id: PassiveType) => {
        const i = schools.indexOf(attuneSchool(id)!);
        return i === -1 ? schools.length : i;
    };
    return PASSIVE_TYPES.filter(
        (id) => attuneSchool(id) !== null && (passiveScrolls[id] ?? 0) > 0
    ).sort((a, b) => rank(a) - rank(b));
};

// Every legendary whose named ability is in `school` (exact match, like the
// epics' school augments), in catalogue order.
export const schoolLegendaries = (school: SchoolType): PassiveType[] =>
    PASSIVE_TYPES.filter((id) => {
        const def = PASSIVE_DEFS[id];
        return def.tier === "legendary" && SPELL_DEFS[def.ability].school === school;
    });

export interface AttunePool {
    // Every legendary of the school (the result card's list).
    all: PassiveType[];
    // The ones not yet learned.
    unlearned: PassiveType[];
    // What the roll picks from: the unlearned ones, or all once every one is known.
    candidates: PassiveType[];
}

export const attunePool = (learned: readonly PassiveType[], id: PassiveType): AttunePool => {
    const school = attuneSchool(id);
    const all = school ? schoolLegendaries(school) : [];
    const unlearned = all.filter((l) => !learned.includes(l));
    return { all, unlearned, candidates: unlearned.length > 0 ? unlearned : all };
};

// The legendary a roll in [0, 1) gives (null when the pool is empty).
export const attuneOutcome = (
    learned: readonly PassiveType[],
    id: PassiveType,
    roll: number
): PassiveType | null => {
    const { candidates } = attunePool(learned, id);
    if (candidates.length === 0) return null;
    const index = Math.floor(roll * candidates.length);
    return candidates[Math.min(Math.max(index, 0), candidates.length - 1)]!;
};

// The specials Attune takes: any slottable one (never the Soul Prism), in
// SPECIAL_ITEMS order.
export const ATTUNE_SPECIALS: readonly string[] = SPECIAL_ITEMS.filter(isSlottableSpecial).map(
    (s) => s.id
);

export const isAttuneSpecial = (id: string): boolean => ATTUNE_SPECIALS.includes(id);

// How many of each special a set of picks uses.
const usage = (picks: readonly string[]): Map<string, number> => {
    const used = new Map<string, number>();
    for (const sid of picks) used.set(sid, (used.get(sid) ?? 0) + 1);
    return used;
};

// The specials for the cost row: keeps each pick while the player still holds
// enough of it, then fills the empty slots from what is left, most-held first
// (ties in SPECIAL_ITEMS order). Shorter than the cost when the player is short.
export const fillAttuneSpecials = (
    held: Record<string, number>,
    picks: readonly string[] = []
): string[] => {
    const out: string[] = [];
    const left = (sid: string) => (held[sid] ?? 0) - (usage(out).get(sid) ?? 0);
    for (const sid of picks) {
        if (out.length >= PASSIVE_ATTUNE_COST.specials) break;
        if (isAttuneSpecial(sid) && left(sid) > 0) out.push(sid);
    }
    while (out.length < PASSIVE_ATTUNE_COST.specials) {
        let best: string | null = null;
        for (const sid of ATTUNE_SPECIALS) {
            if (left(sid) > 0 && (best === null || left(sid) > left(best))) best = sid;
        }
        if (best === null) break;
        out.push(best);
    }
    return out;
};

// "Tap to change" on a cost-row slot: the next special (in SPECIAL_ITEMS order,
// wrapping) the player holds a spare of, given the other slots' picks.
export const cycleAttuneSpecial = (
    held: Record<string, number>,
    picks: readonly string[],
    slot: number
): string[] => {
    const current = picks[slot];
    const others = usage(picks.filter((_, i) => i !== slot));
    const start = current ? ATTUNE_SPECIALS.indexOf(current) : -1;
    for (let step = 1; step <= ATTUNE_SPECIALS.length; step++) {
        const sid = ATTUNE_SPECIALS[(start + step) % ATTUNE_SPECIALS.length]!;
        if (sid === current) break;
        if ((held[sid] ?? 0) - (others.get(sid) ?? 0) > 0) {
            const next = [...picks];
            next[slot] = sid;
            return next;
        }
    }
    return [...picks];
};

export interface AttuneContext {
    passiveScrolls: Partial<Record<PassiveType, number>>;
    learnedPassives: readonly PassiveType[];
    specials: Record<string, number>;
    coins: number;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

// Whether attuning `id` with these specials would succeed, and the hint saying
// why not (or what it does).
export const attuneStatus = (
    ctx: AttuneContext,
    id: PassiveType,
    picks: readonly string[]
): ActionStatus => {
    const school = isPassiveType(id) ? attuneSchool(id) : null;
    if (!school) return { enabled: false, hint: "Only epic passive scrolls attune." };
    if ((ctx.passiveScrolls[id] ?? 0) < 1) return { enabled: false, hint: "No scroll to attune." };
    if (attunePool(ctx.learnedPassives, id).candidates.length === 0) {
        return { enabled: false, hint: `No ${schoolLabel(school)} legendaries yet.` };
    }
    const short: string[] = [];
    const known = picks.filter(isAttuneSpecial);
    const overdrawn = [...usage(known)].some(([sid, n]) => (ctx.specials[sid] ?? 0) < n);
    const missing = PASSIVE_ATTUNE_COST.specials - known.length;
    if (overdrawn || known.length !== picks.length || picks.length > PASSIVE_ATTUNE_COST.specials) {
        short.push(`${PASSIVE_ATTUNE_COST.specials} specials you hold`);
    } else if (missing > 0) {
        short.push(plural(missing, "more special"));
    }
    if (ctx.coins < PASSIVE_ATTUNE_COST.coins) {
        short.push(`${PASSIVE_ATTUNE_COST.coins - ctx.coins} more coins`);
    }
    if (short.length > 0) return { enabled: false, hint: `Need ${short.join(", ")}.` };
    return {
        enabled: true,
        hint: `Attunes ${PASSIVE_DEFS[id].name} into a random ${schoolLabel(school)} legendary.`,
    };
};

// Toast copy after an attune: "Attuned Kindling → Twin Flame Scroll".
export const attuneToast = (id: PassiveType, result: PassiveType): string =>
    `Attuned ${PASSIVE_DEFS[id].name} → ${PASSIVE_DEFS[result].name} Scroll`;
