import { describe, it, expect, vi } from "vitest";
import AssignSpell from "./AssignSpell";
import type Spell from "./Spell";
import { SPELL_DEFS, SPELL_TYPES } from "@/types/game";
import type { SpellOptions, SpellType } from "@/types/game";
import { ASCENDED_SCHOOLS, type SchoolType } from "@/config/classes";

const BASE_SCHOOLS: SchoolType[] = ["arcane", "fire", "light", "frost", "earth", "dark"];

// Spell base (a Phaser Sprite) replaced with a plain class at the entity seam, so
// each subclass's constructor defaults land on the instance untouched.
vi.mock("./Spell", () => ({
    default: class {
        constructor(config: Record<string, unknown>) {
            Object.assign(this, config);
        }
        cleanup(): void {}
        // Chainable Sprite setters a few subclass constructors call.
        setScale(): this {
            return this;
        }
        setTint(): this {
            return this;
        }
        setAlpha(): this {
            return this;
        }
    },
}));

// Minimal scene/player stubs for constructors that touch them after super().
const baseConfig = (): SpellOptions =>
    ({
        scene: { events: { on: vi.fn(), once: vi.fn(), off: vi.fn() } },
        player: { x: 0, y: 0, centre: () => ({ x: 0, y: 0 }), stats: { magic_power: 0 } },
    }) as unknown as SpellOptions;

// Every spell AssignSpell can build — kept literal so a spell missing from the
// registry (or vice versa) fails here, not just at the type level.
const ALL_SPELLS: SpellType[] = [
    "Absolution",
    "AimedShot",
    "BattleStomp",
    "BloodFurnace",
    "Charge",
    "Consecration",
    "Doom",
    "Rewind",
    "EarthShield",
    "Enrage",
    "Enfeeble",
    "Entangle",
    "Eruption",
    "Undertow",
    "Faith",
    "Fireball",
    "Focus",
    "ForkedBolt",
    "Frostbolt",
    "GlassSpire",
    "GraniteSigil",
    "SecondDawn",
    "Harmony",
    "Heal",
    "Immolate",
    "Invocation",
    "ManaShield",
    "Miasma",
    "Multishot",
    "Petrify",
    "PowerInfusion",
    "RaiseThrall",
    "RaiseUndead",
    "Retaliation",
    "SanguinePact",
    "RimeAegis",
    "Shatter",
    "SearingRay",
    "SiphonSoul",
    "Smite",
    "SnareTrap",
    "SummonBeast",
    "Veilstep",
    "Verdict",
    "Whirlwind",
];

const build = (type: SpellType): Spell => new AssignSpell(type, baseConfig()) as unknown as Spell;

describe("SPELL_DEFS", () => {
    it("wires fixed sustain modifiers to their owning boons", () => {
        expect(build("SanguinePact")).toMatchObject({ healingReceivedMultiplier: 1.5 });
        expect(build("GraniteSigil")).toMatchObject({ shieldGainMultiplier: 1.2 });
    });
    it("has a def for every SpellType and nothing else", () => {
        expect([...SPELL_TYPES].sort()).toEqual([...ALL_SPELLS].sort());
    });

    it.each(ALL_SPELLS)("%s def is complete", (type) => {
        const def = SPELL_DEFS[type];
        expect(def.name).toBeTruthy();
        expect(def.description).toBeTruthy();
        expect(def.effect).toBeTruthy();
        expect([...BASE_SCHOOLS, ...ASCENDED_SCHOOLS]).toContain(def.school);
    });

    it("uses the class-agnostic display names; ids stay unchanged", () => {
        expect({
            Enrage: SPELL_DEFS.Enrage.name,
            AimedShot: SPELL_DEFS.AimedShot.name,
            Multishot: SPELL_DEFS.Multishot.name,
            Smite: SPELL_DEFS.Smite.name,
            BattleStomp: SPELL_DEFS.BattleStomp.name,
            ManaShield: SPELL_DEFS.ManaShield.name,
        }).toEqual({
            Enrage: "Fury",
            AimedShot: "Piercing Bolt",
            Multishot: "Volley",
            Smite: "Radiant Strike",
            BattleStomp: "Rupture",
            ManaShield: "Barrier",
        });
    });

    it("puts Fireball in the fire school", () => {
        expect(SPELL_DEFS.Fireball.school).toBe("fire");
    });

    it.each(ALL_SPELLS)("%s instance defaults come from its def", (type) => {
        const def = SPELL_DEFS[type];
        const spell = build(type);
        expect(spell.icon_name).toBe(def.icon_name);
        expect(spell.cooldown).toBe(def.cooldown);
        expect(spell.cost).toEqual(def.cost);
        expect(spell.targetKind).toBe(def.targetKind);
        expect(spell.castRange).toBe(def.castRange);
        if (def.castRange === undefined) expect("castRange" in spell).toBe(false);
    });

    it.each(ALL_SPELLS)("%s carries an alternate state only if its def has one", (type) => {
        expect("alternate" in build(type)).toBe(SPELL_DEFS[type].alternate !== undefined);
    });

    // #739: a def's alternate state reaches the spell through its defaults.
    it("passes a def's alternate state to the instance", () => {
        const alternate = {
            name: "Test Command",
            icon_name: "icon_0000_test",
            cost: { rage: 5, mana: 15, energy: 10 },
            cooldown: 5,
            energyCooldown: 0,
            targetKind: "enemy" as const,
        };
        SPELL_DEFS.Fireball.alternate = alternate;
        try {
            expect(build("Fireball").alternate).toBe(alternate);
        } finally {
            delete SPELL_DEFS.Fireball.alternate;
        }
    });

    it("gives each instance its own cost object", () => {
        const spell = build("Fireball");
        expect(spell.cost).not.toBe(SPELL_DEFS.Fireball.cost);
    });

    it("still lets caller config override the def", () => {
        const spell = new AssignSpell("Fireball", {
            ...baseConfig(),
            cooldown: 99,
        }) as unknown as Spell;
        expect(spell.cooldown).toBe(99);
    });
});
