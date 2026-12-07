import { SPELL_DEFS, type SpellLevel, type SpellType } from "@/types/game";
import { ASCENDED_SCHOOLS, type AnySchool, type Ascension } from "@/config/classes";
import type { PlayerName } from "@entities/Player/AssignClass";
import { hasSchool } from "./classKits";

// Scroll drops (#385). A `scroll` loot-table entry drops one scroll, of a spell
// rolled from SCROLL_DROP_WEIGHTS, into the unread `scrolls` save slice.

// Drop rates for the `scroll` loot-table entry, in `Enemy.dropLoot`'s "drops per
// kill x 100" units: 5% from a regular mob, exactly one from a miniboss.
export const SCROLL_DROP_RATE = { mob: 5, miniboss: 100 } as const;

// Dropped scrolls are always L1; higher levels come from merging at the Arcanum (#386).
export const SCROLL_DROP_LEVEL: SpellLevel = 1;

// The scroll loot table: each spell's relative chance of being the scroll that
// drops. Base-school spells drop off-class too (universal drop, #384); combo
// schools require an ascended character with that school (#695). All weigh
// the same for now. Keyed by SpellType, so a new spell is a type error
// until it is added here; scrollDrops.test.ts fails on it too.
export const SCROLL_DROP_WEIGHTS: Record<SpellType, number> = {
    Absolution: 1,
    AimedShot: 1,
    BattleStomp: 1,
    BloodFurnace: 1,
    Charge: 1,
    Consecration: 1,
    Doom: 1,
    Rewind: 1,
    EarthShield: 1,
    Enrage: 1,
    Enfeeble: 1,
    Entangle: 1,
    Eruption: 1,
    Undertow: 1,
    Faith: 1,
    Fireball: 1,
    Focus: 1,
    ForkedBolt: 1,
    Frostbolt: 1,
    GlassSpire: 1,
    GraniteSigil: 1,
    Harmony: 1,
    SecondDawn: 1,
    Heal: 1,
    Immolate: 1,
    Invocation: 1,
    ManaShield: 1,
    Miasma: 1,
    Multishot: 1,
    Petrify: 1,
    PowerInfusion: 1,
    Shatter: 1,
    SearingRay: 1,
    SiphonSoul: 1,
    Smite: 1,
    SnareTrap: 1,
    SummonBeast: 1,
    RaiseThrall: 1,
    RaiseUndead: 1,
    Retaliation: 1,
    SanguinePact: 1,
    RimeAegis: 1,
    Veilstep: 1,
    Verdict: 1,
    Whirlwind: 1,
};

// A spell weighted 0 never drops.
const POOL = (Object.entries(SCROLL_DROP_WEIGHTS) as [SpellType, number][]).filter(
    ([, weight]) => weight > 0
);
const COMBO_SCHOOLS = new Set<AnySchool>(ASCENDED_SCHOOLS);

// The spell a dropped scroll is for: `roll` in [0, 1) walks the pool, each spell
// taking a share of the range in proportion to its weight. Enemies drop sealed
// scrolls instead (#1061); this stays for god mode, debug and tests.
export const rollScrollSpell = (
    character: PlayerName | null,
    ascension: Ascension | null,
    roll: number = Math.random()
): SpellType => {
    const pool = POOL.filter(([spell]) => {
        const school = SPELL_DEFS[spell].school;
        return (
            !COMBO_SCHOOLS.has(school) ||
            (ascension !== null && hasSchool(character, ascension, school))
        );
    });
    const total = pool.reduce((sum, [, weight]) => sum + weight, 0);
    let left = roll * total;
    for (const [spell, weight] of pool) {
        if (left < weight) return spell;
        left -= weight;
    }
    // Only float rounding at the very top of the range gets here.
    return pool[pool.length - 1]![0];
};
