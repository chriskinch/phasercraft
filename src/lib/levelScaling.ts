import { SPELL_DEFS } from "@/types/game";
import type { SpellLevel, SpellType } from "@/types/game";
import type { EffectValue } from "@entities/UI/StatusEffects";

// Spell-level scaling (#387), Phaser-free. Each spell declares per-aspect
// curves in SPELL_DEFS[type].scaling; an aspect without a curve keeps its L1
// value at every level.

export const levelFactor = (
    spell: SpellType | undefined,
    aspect: string,
    level: SpellLevel
): number => (spell ? (SPELL_DEFS[spell].scaling[aspect]?.[level] ?? 1) : 1);

// Floating-point slack when counting whole ticks (3 × 1.15 / 0.5 is 6.8999…).
const EPSILON = 1e-9;
const clean = (value: number): number => Math.round(value * 1e9) / 1e9;

// A duration with the player's effect-duration bonus (`pct`, whole percent;
// docs/specs/passives.md → Rules). Units are the caller's (s or ms), shared by
// `base` and `tick`. A non-ticking effect scales exactly. A ticking one (DoT,
// HoT, per-second boon) keeps whole ticks: the new duration rounds up to the
// next whole tick interval, and any bonus > 0 adds at least one tick
// (3 s / 0.5 s at +15% = 3.45 s → 3.5 s, 7 ticks). No bonus: `base` as-is.
export const extendDuration = (base: number, pct: number, tick?: number): number => {
    if (!pct || !(base > 0)) return base;
    const extended = base * (1 + pct / 100);
    if (!tick || !(tick > 0)) return extended;
    const ticks =
        pct > 0
            ? Math.max(Math.ceil(extended / tick - EPSILON), Math.floor(base / tick + EPSILON) + 1)
            : Math.max(1, Math.floor(extended / tick + EPSILON));
    return clean(ticks * tick);
};

// A spell's effect duration at `level` (its `aspect` curve, "duration" by
// default) with the effect-duration bonus: the one expression combat and the
// ability preview share.
export const scaledDuration = (
    spell: SpellType | undefined,
    base: number,
    level: SpellLevel,
    pct = 0,
    tick?: number,
    aspect = "duration"
): number => extendDuration(base * levelFactor(spell, aspect, level), pct, tick);

// Scale a buff/bane stat-modifier map, each stat by its own aspect (the stat
// name). Flat values are multiplied; functions of the base stat have their
// result multiplied. Unscaled entries are returned as-is.
export const scaleEffect = <T extends Record<string, EffectValue>>(
    spell: SpellType | undefined,
    base: T,
    level: SpellLevel
): T => {
    const scaled: Record<string, EffectValue> = {};
    for (const [key, entry] of Object.entries(base)) {
        const f = levelFactor(spell, key, level);
        scaled[key] =
            f === 1
                ? entry
                : typeof entry === "function"
                  ? (bs: number) => entry(bs) * f
                  : entry * f;
    }
    return scaled as T;
};

// "135% power, 120% duration" — the aspects that differ from L1 at `level`;
// empty when nothing scales (the ability card then hides its Next line).
export const levelSummary = (spell: SpellType, level: SpellLevel): string =>
    Object.entries(SPELL_DEFS[spell].scaling)
        .flatMap(([aspect, curve]) =>
            curve && curve[level] !== 1
                ? [`${Math.round(curve[level] * 100)}% ${aspectLabel(aspect)}`]
                : []
        )
        .join(", ");

// `critical_chance` → "critical chance", `hpPerTick` → "hp per tick".
const aspectLabel = (aspect: string): string =>
    aspect
        .replace(/_/g, " ")
        .replace(/([a-z])([A-Z])/g, "$1 $2")
        .toLowerCase();
