import type { PlayerName } from "@entities/Player/AssignClass";
import type { SpellType } from "@entities/Spells/AssignSpell";
import { playerSchools, type AnySchool, type Ascension } from "@/config/classes";
import { SPELL_DEFS } from "@/types/game";

// Each class's kit spells. Phaser-free so the store can read class membership
// without importing the Player classes. A new character learns only its
// STARTING_SPELL; the rest of the kit is found as scrolls (or granted by the
// god-mode starter items).
export const CLASS_KITS: Record<PlayerName, readonly SpellType[]> = {
    Cleric: ["Heal", "Smite", "PowerInfusion", "Consecration", "Faith"],
    Mage: ["Fireball", "Frostbolt", "EarthShield", "ManaShield", "Invocation"],
    Occultist: ["Frostbolt", "SiphonSoul", "Enfeeble", "BloodFurnace"],
    Ranger: ["SnareTrap", "Multishot", "AimedShot", "Focus", "SummonBeast"],
    Warrior: ["Whirlwind", "Enrage", "BattleStomp", "Retaliation", "Charge"],
};

// The one spell each class starts with, learned at L1 in the first slot. The
// Player builds its spells from the stored `abilityLoadout` (seeded from this).
export const STARTING_SPELL: Record<PlayerName, SpellType> = {
    Cleric: "Smite",
    Mage: "Fireball",
    Occultist: "Frostbolt",
    Ranger: "SnareTrap",
    Warrior: "Whirlwind",
};

// Every spell id the game knows. A Record keyed by SpellType so the compiler
// flags a spell added to AssignSpell but missing here.
const KNOWN_SPELLS: Record<SpellType, true> = {
    Absolution: true,
    AimedShot: true,
    BattleStomp: true,
    BloodFurnace: true,
    Charge: true,
    Consecration: true,
    Doom: true,
    Rewind: true,
    EarthShield: true,
    Enrage: true,
    Enfeeble: true,
    Entangle: true,
    Eruption: true,
    Undertow: true,
    Faith: true,
    Fireball: true,
    Focus: true,
    ForkedBolt: true,
    Frostbolt: true,
    GlassSpire: true,
    GraniteSigil: true,
    SecondDawn: true,
    Harmony: true,
    Heal: true,
    Immolate: true,
    Invocation: true,
    ManaShield: true,
    Miasma: true,
    Multishot: true,
    Petrify: true,
    PowerInfusion: true,
    Shatter: true,
    SearingRay: true,
    SiphonSoul: true,
    Smite: true,
    SnareTrap: true,
    SummonBeast: true,
    RaiseThrall: true,
    RaiseUndead: true,
    Retaliation: true,
    SanguinePact: true,
    RimeAegis: true,
    Veilstep: true,
    Verdict: true,
    Whirlwind: true,
};

export const isKnownSpell = (id: unknown): id is SpellType =>
    typeof id === "string" && Object.prototype.hasOwnProperty.call(KNOWN_SPELLS, id);

export const isKnownClass = (id: unknown): id is PlayerName =>
    typeof id === "string" && Object.prototype.hasOwnProperty.call(CLASS_KITS, id);

// Whether a character has a school: its base class's schools, or once
// ascended the ascended class's (both base classes' schools + the combo
// schools their pairing gives, doubled ones such as flare = fire × fire too).
export const hasSchool = (
    character: PlayerName | null,
    ascension: Ascension | null,
    school: AnySchool
): boolean => isKnownClass(character) && playerSchools(character, ascension).includes(school);

// A character can learn a spell when it has the spell's school
// (docs/specs/ascension.md). Scrolls of other schools can't be read, and a
// learned spell whose school the character lacks is dormant: kept, never slotted.
export const canLearn = (
    character: PlayerName | null,
    ascension: Ascension | null,
    spell: SpellType
): boolean => hasSchool(character, ascension, SPELL_DEFS[spell].school);
