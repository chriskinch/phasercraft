// @vitest-environment node
import { describe, it, expect } from "vitest";
import { CLASS_KITS, canLearn, hasSchool } from "./classKits";
import { SPELL_DEFS, SPELL_TYPES, type SpellDef } from "@/types/game";
import {
    ASCENDED_CLASSES,
    ASCENDED_SCHOOLS,
    getAscendedSchools,
    type Ascension,
} from "@/config/classes";
import type { PlayerName } from "@entities/Player/AssignClass";

describe("canLearn", () => {
    it("gates Searing Ray to ascended beam-school characters", () => {
        for (const character of Object.keys(CLASS_KITS) as PlayerName[]) {
            expect(canLearn(character, null, "SearingRay")).toBe(false);
        }
        expect(canLearn("Mage", { class: "wizard", second: "Mage" }, "SearingRay")).toBe(true);
        expect(canLearn("Cleric", { class: "monk", second: "Occultist" }, "SearingRay")).toBe(
            false
        );
    });

    it.each(Object.keys(CLASS_KITS) as PlayerName[])("%s can learn its whole kit", (character) => {
        CLASS_KITS[character].forEach((spell) =>
            expect(canLearn(character, null, spell)).toBe(true)
        );
    });

    it("allows another class's spell in a shared school", () => {
        // Mana Shield: arcane, a Warrior school.
        expect(canLearn("Warrior", null, "ManaShield")).toBe(true);
    });

    it("refuses a spell outside the character's schools", () => {
        // Occultist (frost/dark) lost Fireball (fire).
        expect(canLearn("Occultist", null, "Fireball")).toBe(false);
        expect(canLearn("Mage", null, "Heal")).toBe(false);
    });

    it("refuses everything without a class", () => {
        SPELL_TYPES.forEach((spell) => expect(canLearn(null, null, spell)).toBe(false));
    });

    it("uses the ascended class's schools once ascended", () => {
        // Warrior (arcane/fire) can't learn Heal (light); a Paladin (+ Cleric) can.
        expect(canLearn("Warrior", null, "Heal")).toBe(false);
        expect(canLearn("Warrior", { class: "paladin", second: "Cleric" }, "Heal")).toBe(true);
    });

    it("keeps the base schools when ascended", () => {
        const deathKnight = { class: "death knight" as const, second: "Occultist" as const };
        expect(canLearn("Warrior", deathKnight, "Whirlwind")).toBe(true);
        expect(canLearn("Warrior", deathKnight, "SiphonSoul")).toBe(true);
        expect(canLearn("Warrior", deathKnight, "Heal")).toBe(false);
    });
});

// Combo-school fixtures exercise additional schools beyond the shipped roster.
describe("combo-school spells", () => {
    const FLARE_SPELL: SpellDef = { ...SPELL_DEFS.Fireball, name: "Fixture", school: "flare" };
    const HOLY_SPELL: SpellDef = { ...SPELL_DEFS.Heal, name: "Fixture", school: "holy" };
    // flare = fire × fire: Priest (Cleric × Cleric), Paladin (Warrior × Cleric).
    const priest: Ascension = { class: "priest", second: "Cleric" };
    const paladin: Ascension = { class: "paladin", second: "Cleric" };
    // Monk (Cleric × Occultist) has fire but no fire × fire pairing.
    const monk: Ascension = { class: "monk", second: "Occultist" };

    it("is learnable by an ascended class with the school, doubled schools too", () => {
        expect(hasSchool("Cleric", priest, FLARE_SPELL.school)).toBe(true);
        expect(hasSchool("Warrior", paladin, FLARE_SPELL.school)).toBe(true);
        expect(hasSchool("Warrior", paladin, HOLY_SPELL.school)).toBe(true);
    });

    it("is not learnable by a base class, even one with both base schools", () => {
        (Object.keys(CLASS_KITS) as PlayerName[]).forEach((character) => {
            expect(hasSchool(character, null, FLARE_SPELL.school)).toBe(false);
            expect(hasSchool(character, null, HOLY_SPELL.school)).toBe(false);
        });
    });

    it("is not learnable by an ascended class without the school", () => {
        expect(hasSchool("Cleric", monk, FLARE_SPELL.school)).toBe(false);
        expect(hasSchool("Cleric", monk, HOLY_SPELL.school)).toBe(false);
    });

    it("follows getAscendedSchools for every ascended class and combo school", () => {
        ASCENDED_CLASSES.forEach((cls) => {
            const ascension: Ascension = { class: cls, second: "Warrior" };
            ASCENDED_SCHOOLS.forEach((school) =>
                expect(hasSchool("Warrior", ascension, school)).toBe(
                    getAscendedSchools(cls).includes(school)
                )
            );
        });
    });

    it("needs a class", () => {
        expect(hasSchool(null, priest, FLARE_SPELL.school)).toBe(false);
    });
});

describe("Verdict school access", () => {
    it.each([
        ["Warrior", { class: "paladin", second: "Cleric" }],
        ["Mage", { class: "elementalist", second: "Cleric" }],
        ["Ranger", { class: "druid", second: "Cleric" }],
    ] as const)("is learnable by the smite pairing %s", (character, ascension) => {
        expect(canLearn(character, ascension, "Verdict")).toBe(true);
    });
    it("is unavailable to base classes and unrelated ascensions", () => {
        for (const character of Object.keys(CLASS_KITS) as PlayerName[]) {
            expect(canLearn(character, null, "Verdict")).toBe(false);
        }
        expect(canLearn("Cleric", { class: "priest", second: "Cleric" }, "Verdict")).toBe(false);
    });
});

describe("Entangle school access", () => {
    it.each([
        ["Cleric", { class: "elementalist", second: "Mage" }],
        ["Mage", { class: "elementalist", second: "Cleric" }],
        ["Cleric", { class: "druid", second: "Ranger" }],
        ["Ranger", { class: "druid", second: "Cleric" }],
    ] as const)("is learnable by the nature pairing %s", (character, ascension) => {
        expect(canLearn(character, ascension, "Entangle")).toBe(true);
    });
    it("is unavailable to base classes and unrelated ascensions", () => {
        for (const character of Object.keys(CLASS_KITS) as PlayerName[]) {
            expect(canLearn(character, null, "Entangle")).toBe(false);
        }
        expect(canLearn("Mage", { class: "wizard", second: "Mage" }, "Entangle")).toBe(false);
    });
});

describe("Eruption school access", () => {
    it.each([
        ["Mage", { class: "enchanter", second: "Warrior" }],
        ["Warrior", { class: "enchanter", second: "Mage" }],
        ["Cleric", { class: "elementalist", second: "Mage" }],
        ["Cleric", { class: "druid", second: "Ranger" }],
        ["Mage", { class: "wizard", second: "Mage" }],
        ["Ranger", { class: "conjurer", second: "Mage" }],
        ["Warrior", { class: "warden", second: "Ranger" }],
    ] as const)("is learnable by the lava pairing %s", (character, ascension) => {
        expect(canLearn(character, ascension, "Eruption")).toBe(true);
    });
    it("is unavailable to base classes and pairings without fire and earth", () => {
        for (const character of Object.keys(CLASS_KITS) as PlayerName[]) {
            expect(canLearn(character, null, "Eruption")).toBe(false);
        }
        expect(canLearn("Cleric", { class: "paladin", second: "Warrior" }, "Eruption")).toBe(false);
        expect(canLearn("Occultist", { class: "warlock", second: "Mage" }, "Eruption")).toBe(false);
    });
});

describe("Immolate school access", () => {
    it.each([
        ["Warrior", { class: "knight", second: "Warrior" }],
        ["Warrior", { class: "paladin", second: "Cleric" }],
        ["Cleric", { class: "paladin", second: "Warrior" }],
        ["Mage", { class: "enchanter", second: "Warrior" }],
        ["Cleric", { class: "priest", second: "Cleric" }],
        ["Cleric", { class: "elementalist", second: "Mage" }],
        ["Mage", { class: "wizard", second: "Mage" }],
    ] as const)("is learnable by the flare pairing %s", (character, ascension) => {
        expect(canLearn(character, ascension, "Immolate")).toBe(true);
    });
    it("is unavailable to base classes and pairings without two fire schools", () => {
        for (const character of Object.keys(CLASS_KITS) as PlayerName[]) {
            expect(canLearn(character, null, "Immolate")).toBe(false);
        }
        expect(canLearn("Occultist", { class: "warlock", second: "Mage" }, "Immolate")).toBe(false);
        expect(canLearn("Ranger", { class: "hunter", second: "Ranger" }, "Immolate")).toBe(false);
    });
});

describe("Absolution school access", () => {
    it.each([
        ["Warrior", { class: "paladin", second: "Cleric" }],
        ["Cleric", { class: "paladin", second: "Warrior" }],
        ["Cleric", { class: "priest", second: "Cleric" }],
        ["Cleric", { class: "elementalist", second: "Mage" }],
        ["Mage", { class: "elementalist", second: "Cleric" }],
    ] as const)("is learnable by the holy pairing %s", (character, ascension) => {
        expect(canLearn(character, ascension, "Absolution")).toBe(true);
    });
    it("is unavailable to base classes and pairings without light and fire", () => {
        for (const character of Object.keys(CLASS_KITS) as PlayerName[]) {
            expect(canLearn(character, null, "Absolution")).toBe(false);
        }
        expect(canLearn("Mage", { class: "wizard", second: "Mage" }, "Absolution")).toBe(false);
    });
});

describe("Rime Aegis school access", () => {
    it.each([
        ["Cleric", { class: "elementalist", second: "Mage" }],
        ["Mage", { class: "elementalist", second: "Cleric" }],
        ["Cleric", { class: "monk", second: "Occultist" }],
        ["Occultist", { class: "monk", second: "Cleric" }],
    ] as const)("is learnable by the cryo pairing %s", (character, ascension) => {
        expect(canLearn(character, ascension, "RimeAegis")).toBe(true);
    });
    it("is unavailable to base classes and unrelated ascensions", () => {
        for (const character of Object.keys(CLASS_KITS) as PlayerName[]) {
            expect(canLearn(character, null, "RimeAegis")).toBe(false);
        }
        expect(canLearn("Mage", { class: "wizard", second: "Mage" }, "RimeAegis")).toBe(false);
    });
});

describe("Shatter school access", () => {
    it.each([
        ["Mage", { class: "wizard", second: "Mage" }],
        ["Mage", { class: "warlock", second: "Occultist" }],
        ["Occultist", { class: "warlock", second: "Mage" }],
        ["Occultist", { class: "necromancer", second: "Occultist" }],
    ] as const)("is learnable by the ice pairing %s", (character, ascension) => {
        expect(canLearn(character, ascension, "Shatter")).toBe(true);
    });
    it("is unavailable to base classes and unrelated ascensions", () => {
        for (const character of Object.keys(CLASS_KITS) as PlayerName[]) {
            expect(canLearn(character, null, "Shatter")).toBe(false);
        }
        expect(canLearn("Mage", { class: "elementalist", second: "Cleric" }, "Shatter")).toBe(
            false
        );
    });
});

describe("Granite Sigil school access", () => {
    it.each([
        ["Warrior", { class: "enchanter", second: "Mage" }],
        ["Ranger", { class: "warden", second: "Warrior" }],
        ["Mage", { class: "wizard", second: "Mage" }],
        ["Mage", { class: "conjurer", second: "Ranger" }],
        ["Ranger", { class: "hunter", second: "Ranger" }],
    ] as const)("is learnable by the fortify pairing %s", (character, ascension) => {
        expect(canLearn(character, ascension, "GraniteSigil")).toBe(true);
    });
    it("rejects base classes and an unrelated ascension", () => {
        for (const character of Object.keys(CLASS_KITS) as PlayerName[])
            expect(canLearn(character, null, "GraniteSigil")).toBe(false);
        expect(canLearn("Cleric", { class: "priest", second: "Cleric" }, "GraniteSigil")).toBe(
            false
        );
    });
});

describe("Sanguine Pact school access", () => {
    it.each([
        ["Occultist", { class: "death knight", second: "Warrior" }],
        ["Mage", { class: "warlock", second: "Occultist" }],
        ["Cleric", { class: "monk", second: "Occultist" }],
    ] as const)("is learnable by the blood pairing %s", (character, ascension) => {
        expect(canLearn(character, ascension, "SanguinePact")).toBe(true);
    });
    it("rejects base classes and an unrelated ascension", () => {
        for (const character of Object.keys(CLASS_KITS) as PlayerName[])
            expect(canLearn(character, null, "SanguinePact")).toBe(false);
        expect(canLearn("Mage", { class: "wizard", second: "Mage" }, "SanguinePact")).toBe(false);
    });
});

describe("Miasma school access", () => {
    it.each([
        ["Mage", { class: "warlock", second: "Occultist" }],
        ["Occultist", { class: "warlock", second: "Mage" }],
        ["Ranger", { class: "assassin", second: "Occultist" }],
        ["Occultist", { class: "assassin", second: "Ranger" }],
    ] as const)("is learnable by the poison pairing %s", (character, ascension) => {
        expect(canLearn(character, ascension, "Miasma")).toBe(true);
    });
    it("is unavailable to base classes and pairings without earth and dark", () => {
        for (const character of Object.keys(CLASS_KITS) as PlayerName[]) {
            expect(canLearn(character, null, "Miasma")).toBe(false);
        }
        expect(canLearn("Cleric", { class: "priest", second: "Cleric" }, "Miasma")).toBe(false);
        expect(canLearn("Mage", { class: "wizard", second: "Mage" }, "Miasma")).toBe(false);
    });
});

describe("Raise Thrall school access", () => {
    it.each([
        ["Mage", { class: "warlock", second: "Occultist" }],
        ["Occultist", { class: "necromancer", second: "Occultist" }],
    ] as const)("is learnable by the undead pairing %s", (character, ascension) => {
        expect(canLearn(character, ascension, "RaiseThrall")).toBe(true);
    });
    it("rejects base classes and an unrelated ascension", () => {
        for (const character of Object.keys(CLASS_KITS) as PlayerName[])
            expect(canLearn(character, null, "RaiseThrall")).toBe(false);
        expect(canLearn("Cleric", { class: "priest", second: "Cleric" }, "RaiseThrall")).toBe(
            false
        );
    });
});

describe("Petrify school access", () => {
    it.each([
        ["Mage", { class: "wizard", second: "Mage" }],
        ["Mage", { class: "warlock", second: "Occultist" }],
        ["Mage", { class: "conjurer", second: "Ranger" }],
        ["Ranger", { class: "conjurer", second: "Mage" }],
        ["Occultist", { class: "assassin", second: "Ranger" }],
        ["Ranger", { class: "assassin", second: "Occultist" }],
    ] as const)("is learnable by the stone pairing %s", (character, ascension) => {
        expect(canLearn(character, ascension, "Petrify")).toBe(true);
    });
    it("rejects base classes and an unrelated ascension", () => {
        for (const character of Object.keys(CLASS_KITS) as PlayerName[])
            expect(canLearn(character, null, "Petrify")).toBe(false);
        expect(canLearn("Cleric", { class: "priest", second: "Cleric" }, "Petrify")).toBe(false);
    });
});
