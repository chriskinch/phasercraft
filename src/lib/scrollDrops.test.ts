// @vitest-environment node
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { SPELL_TYPES, SPELL_DEFS } from "@/types/game";
import type { SpellType } from "@/types/game";
import { ASCENDED_SCHOOLS, type Ascension, type AnySchool } from "@/config/classes";
import type { PlayerName } from "@entities/Player/AssignClass";
import { hasSchool } from "./classKits";
import { SCROLL_DROP_RATE, SCROLL_DROP_WEIGHTS, rollScrollSpell } from "./scrollDrops";

// The scroll loot table must keep up with the spell roster: a spell missing from
// SCROLL_DROP_WEIGHTS can never drop, so adding a spell without adding it here
// fails this suite (and typecheck, via the Record).

const ROOT = path.resolve(__dirname, "../..");

const POOL = Object.keys(SCROLL_DROP_WEIGHTS).sort();

// Spell ids in AssignSpell's class map — every spell the game can build. Read
// from source, as scrollSprites.test.ts does, so no Phaser is loaded.
const registeredSpells = (): string[] => {
    const src = readFileSync(path.join(ROOT, "src/entities/Spells/AssignSpell.ts"), "utf8");
    const block = /const classes = \{([^}]*)\}/.exec(src)?.[1] ?? "";
    return block
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
        .sort();
};

// Each spell's share of the [0, 1) roll range, in pool order.
const entriesFor = (character: PlayerName | null, ascension: Ascension | null) =>
    (Object.entries(SCROLL_DROP_WEIGHTS) as [SpellType, number][]).filter(([spell]) => {
        const school = SPELL_DEFS[spell].school;
        return (
            !(ASCENDED_SCHOOLS as readonly string[]).includes(school) ||
            (ascension !== null && hasSchool(character, ascension, school))
        );
    });

const bands = (character: PlayerName | null = null, ascension: Ascension | null = null) => {
    const entries = entriesFor(character, ascension);
    const total = entries.reduce((sum, [, weight]) => sum + weight, 0);
    let from = 0;
    return entries.map(([spell, weight]) => {
        const band = { spell, from: from / total, to: (from + weight) / total };
        from += weight;
        return band;
    });
};

describe("scroll loot table", () => {
    it("has every spell in SPELL_DEFS, and nothing else", () => {
        expect(POOL).toEqual([...SPELL_TYPES].sort());
    });

    it("has every spell class registered in AssignSpell", () => {
        expect(registeredSpells().length).toBeGreaterThan(0);
        expect(POOL).toEqual(registeredSpells());
    });

    it.each(SPELL_TYPES)("gives %s a positive drop weight", (spell) => {
        const weight = SCROLL_DROP_WEIGHTS[spell];
        expect(Number.isFinite(weight)).toBe(true);
        expect(weight).toBeGreaterThan(0);
    });

    it.each(SPELL_TYPES)("can roll %s", (spell) => {
        const character =
            spell === "Doom"
                ? "Occultist"
                : [
                        "Rewind",
                        "Shatter",
                        "GlassSpire",
                        "GraniteSigil",
                        "Petrify",
                        "RaiseThrall",
                        "SanguinePact",
                        "Miasma",
                        "Veilstep",
                        "ForkedBolt",
                        "SearingRay",
                    ].includes(spell)
                  ? "Mage"
                  : "Cleric";
        const ascension =
            spell === "SecondDawn"
                ? ({ class: "priest", second: "Cleric" } as const)
                : spell === "Harmony"
                  ? ({ class: "monk", second: "Occultist" } as const)
                  : spell === "Doom"
                    ? ({ class: "necromancer", second: "Occultist" } as const)
                    : spell === "RaiseThrall" ||
                        spell === "SanguinePact" ||
                        spell === "Miasma" ||
                        spell === "Veilstep"
                      ? ({ class: "warlock", second: "Occultist" } as const)
                      : [
                              "Rewind",
                              "Shatter",
                              "GlassSpire",
                              "GraniteSigil",
                              "Petrify",
                              "ForkedBolt",
                              "SearingRay",
                          ].includes(spell)
                        ? ({ class: "wizard", second: "Mage" } as const)
                        : ({ class: "elementalist", second: "Mage" } as const);
        const { from, to } = bands(character, ascension).find((band) => band.spell === spell)!;
        expect(to).toBeGreaterThan(from);
        expect(rollScrollSpell(character, ascension, (from + to) / 2)).toBe(spell);
    });
});

describe("rollScrollSpell", () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it("gives each spell the share of the roll range its weight earns", () => {
        for (const { spell, from, to } of bands()) {
            expect(rollScrollSpell(null, null, from + 1e-9)).toBe(spell);
            expect(rollScrollSpell(null, null, to - 1e-9)).toBe(spell);
        }
    });

    it("preserves existing scroll rates and base-school odds for every character", () => {
        expect(SCROLL_DROP_RATE).toEqual({ mob: 5, miniboss: 100 });
        expect(Object.values(SCROLL_DROP_WEIGHTS).every((weight) => weight === 1)).toBe(true);
        const characters: [PlayerName | null, Ascension | null][] = [
            [null, null],
            ["Warrior", null],
            ["Mage", null],
            ["Warrior", { class: "knight", second: "Warrior" }],
            ["Cleric", { class: "monk", second: "Occultist" }],
        ];
        for (const [character, ascension] of characters) {
            for (const { spell, from, to } of bands(character, ascension)) {
                expect(rollScrollSpell(character, ascension, from + 1e-9)).toBe(spell);
                expect(rollScrollSpell(character, ascension, to - 1e-9)).toBe(spell);
            }
        }
    });

    it("stays in the pool at the very ends of the range", () => {
        const all = bands();
        expect(rollScrollSpell(null, null, 0)).toBe(all[0]!.spell);
        expect(rollScrollSpell(null, null, 1 - Number.EPSILON)).toBe(all[all.length - 1]!.spell);
    });

    it("rolls Math.random by default", () => {
        vi.spyOn(Math, "random").mockReturnValue(0);
        expect(rollScrollSpell(null, null)).toBe(bands()[0]!.spell);
        expect(Math.random).toHaveBeenCalledTimes(1);
    });
});

describe("combo-school scroll eligibility", () => {
    const originalSchool = SPELL_DEFS.Fireball.school;

    beforeEach(() => {
        // Exercise another combo school without changing the production weights.
        SPELL_DEFS.Fireball.school = "flare";
    });

    afterEach(() => {
        SPELL_DEFS.Fireball.school = originalSchool;
        vi.restoreAllMocks();
    });

    it.each<{
        name: string;
        school: AnySchool;
        character: PlayerName | null;
        ascension: Ascension | null;
        eligible: boolean;
    }>([
        {
            name: "no character",
            school: "flare",
            character: null,
            ascension: null,
            eligible: false,
        },
        {
            name: "base fire class",
            school: "flare",
            character: "Warrior",
            ascension: null,
            eligible: false,
        },
        {
            name: "base class with both parents",
            school: "beam",
            character: "Mage",
            ascension: null,
            eligible: false,
        },
        {
            name: "unrelated ascended class",
            school: "flare",
            character: "Occultist",
            ascension: { class: "necromancer", second: "Occultist" },
            eligible: false,
        },
        {
            name: "ascended fire class without doubled school",
            school: "flare",
            character: "Cleric",
            ascension: { class: "monk", second: "Occultist" },
            eligible: false,
        },
        {
            name: "matching doubled school",
            school: "flare",
            character: "Warrior",
            ascension: { class: "knight", second: "Warrior" },
            eligible: true,
        },
        {
            name: "matching mixed school",
            school: "water",
            character: "Warrior",
            ascension: { class: "enchanter", second: "Mage" },
            eligible: true,
        },
        {
            name: "reversed matching pair",
            school: "water",
            character: "Mage",
            ascension: { class: "enchanter", second: "Warrior" },
            eligible: true,
        },
        {
            name: "missing character with ascension",
            school: "flare",
            character: null,
            ascension: { class: "knight", second: "Warrior" },
            eligible: false,
        },
    ])("filters only the combo entry for $name", ({ school, character, ascension, eligible }) => {
        SPELL_DEFS.Fireball.school = school;
        const entries = entriesFor(character, ascension);
        expect(entries.some(([spell]) => spell === "Fireball")).toBe(eligible);
        const total = entries.reduce((sum, [, weight]) => sum + weight, 0);
        let from = 0;
        for (const [spell, weight] of entries) {
            expect(rollScrollSpell(character, ascension, from / total + 1e-9)).toBe(spell);
            expect(rollScrollSpell(character, ascension, (from + weight) / total - 1e-9)).toBe(
                spell
            );
            from += weight;
        }
    });

    it("uses current ascension after ascending or respeccing", () => {
        const { from, to } = bands("Warrior", { class: "knight", second: "Warrior" }).find(
            (band) => band.spell === "Fireball"
        )!;
        const roll = (from + to) / 2;
        expect(rollScrollSpell("Warrior", null, roll)).not.toBe("Fireball");
        expect(rollScrollSpell("Warrior", { class: "knight", second: "Warrior" }, roll)).toBe(
            "Fireball"
        );
        expect(rollScrollSpell("Warrior", { class: "warden", second: "Ranger" }, roll)).not.toBe(
            "Fireball"
        );
    });

    it("filters the pool without drawing extra random numbers", () => {
        const { from, to } = bands("Warrior", { class: "knight", second: "Warrior" }).find(
            (band) => band.spell === "Fireball"
        )!;
        vi.spyOn(Math, "random").mockReturnValue((from + to) / 2);

        expect(rollScrollSpell("Warrior", null)).not.toBe("Fireball");
        expect(Math.random).toHaveBeenCalledTimes(1);
        expect(rollScrollSpell("Warrior", { class: "knight", second: "Warrior" })).toBe("Fireball");
        expect(Math.random).toHaveBeenCalledTimes(2);
    });
});
