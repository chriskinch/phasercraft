import { describe, it, expect, vi } from "vitest";
import {
    extendDuration,
    levelFactor,
    levelSummary,
    scaleEffect,
    scaledDuration,
} from "./levelScaling";
import { SPELL_ASPECTS, SPELL_DEFS, SPELL_LEVEL_POWER } from "@/types/game";
import type { SpellType } from "@/types/game";
import Enrage from "@entities/Spells/Enrage";

// Enrage is given test curves (none ship yet) to exercise multi-aspect scaling.
vi.mock("@/types/game", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/types/game")>();
    return {
        ...actual,
        SPELL_DEFS: {
            ...actual.SPELL_DEFS,
            Enrage: {
                ...actual.SPELL_DEFS.Enrage,
                scaling: {
                    duration: { 1: 1, 2: 1.2, 3: 1.4 },
                    critical_chance: { 1: 1, 2: 1.5, 3: 2 },
                    attack_power: { 1: 1, 2: 2, 3: 3 },
                },
            },
        },
    };
});

describe("levelFactor", () => {
    it("reads the aspect's curve at the level", () => {
        expect(levelFactor("Fireball", "power", 2)).toBe(SPELL_LEVEL_POWER[2]);
        expect(levelFactor("Enrage", "duration", 3)).toBe(1.4);
    });

    it("is 1 for an unscaled aspect, an unscaled spell or no spell", () => {
        expect(levelFactor("Fireball", "duration", 3)).toBe(1);
        expect(levelFactor("Focus", "attack_speed", 3)).toBe(1);
        expect(levelFactor(undefined, "power", 3)).toBe(1);
    });
});

describe("scaleEffect", () => {
    const base = {
        critical_chance: 10,
        attack_power: (bs: number) => bs * 0.2,
        health_regen_rate: -0.25,
    };

    it("scales each stat by its own curve: flat values and functions alike", () => {
        const scaled = scaleEffect("Enrage", base, 2);
        expect(scaled.critical_chance).toBe(15);
        expect(scaled.attack_power(100)).toBeCloseTo(40);
        // No curve → the same entry.
        expect(scaled.health_regen_rate).toBe(-0.25);
    });

    it("is the base at L1 and never mutates it", () => {
        const scaled = scaleEffect("Enrage", base, 1);
        expect(scaled).toEqual(base);
        scaleEffect("Enrage", base, 3);
        expect(base.critical_chance).toBe(10);
    });
});

describe("levelSummary", () => {
    it("lists every aspect that differs from L1", () => {
        expect(levelSummary("Fireball", 2)).toBe("135% power");
        expect(levelSummary("Enrage", 3)).toBe(
            "140% duration, 200% critical chance, 300% attack power"
        );
    });

    it("lists only the aspects with curves", () => {
        expect(levelSummary("Focus", 2)).toBe("135% duration, 135% critical chance");
    });
});

describe("SPELL_DEFS scaling", () => {
    it("every spell scales at least one aspect", () => {
        for (const spell of Object.keys(SPELL_DEFS) as SpellType[]) {
            expect(Object.keys(SPELL_DEFS[spell].scaling), spell).not.toHaveLength(0);
        }
    });

    it("only uses aspects the spell wires up", () => {
        for (const spell of Object.keys(SPELL_DEFS) as SpellType[]) {
            for (const aspect of Object.keys(SPELL_DEFS[spell].scaling)) {
                expect(SPELL_ASPECTS[spell]).toContain(aspect);
            }
        }
    });
});

describe("Spell.setLevel → applyLevel (Enrage)", () => {
    it("re-derives duration and stat modifiers from the L1 bases, without compounding", () => {
        const spell = Object.create(Enrage.prototype) as Enrage;
        Object.assign(spell, {
            spellType: "Enrage",
            level: 1,
            baseDuration: 5,
            baseValue: {
                critical_chance: 10,
                attack_power: (bs: number) => bs * 0.2,
                health_regen_value: (bs: number) => bs,
                health_regen_rate: -0.25,
            },
        });

        spell.setLevel(3);
        spell.setLevel(2);

        expect(spell.duration).toBeCloseTo(6);
        expect(spell.value.critical_chance).toBe(15);
        expect(spell.value.attack_power(100)).toBeCloseTo(40);
        expect(spell.value.health_regen_rate).toBe(-0.25);
    });
});

// Passives S2 (docs/specs/passives.md → Rules): duration bonuses keep whole ticks.
describe("extendDuration", () => {
    const ticks = (duration: number, tick: number) => duration / tick;

    it("rounds a ticking effect up to the next whole tick: 3 s / 0.5 s at +15% → 3.5 s, 7 ticks", () => {
        expect(extendDuration(3, 15, 0.5)).toBe(3.5);
        expect(ticks(extendDuration(3, 15, 0.5), 0.5)).toBe(7);
        // Same in milliseconds.
        expect(extendDuration(3000, 15, 500)).toBe(3500);
    });

    it.each([0.01, 1, 8, 15, 23, 50, 99.9, 150])(
        "adds at least one tick and never ends mid-tick at +%s%%",
        (pct) => {
            for (const [base, tick] of [
                [3, 0.5],
                [5, 0.5],
                [10, 2],
                [4, 1],
                [5000, 1000],
                [3.2, 0.5],
            ] as const) {
                const extended = extendDuration(base, pct, tick);
                expect(Number.isInteger(ticks(extended, tick))).toBe(true);
                expect(Math.floor(ticks(extended, tick))).toBeGreaterThanOrEqual(
                    Math.floor(ticks(base, tick)) + 1
                );
                expect(extended).toBeGreaterThanOrEqual(base * (1 + pct / 100) - 1e-9);
                expect(extended - base * (1 + pct / 100)).toBeLessThan(tick);
            }
        }
    );

    it("scales a non-ticking duration linearly", () => {
        expect(extendDuration(4, 15)).toBeCloseTo(4.6);
        expect(extendDuration(10, 8)).toBeCloseTo(10.8);
        expect(extendDuration(7, 100)).toBe(14);
    });

    it("leaves the duration as-is with no bonus", () => {
        expect(extendDuration(3, 0, 0.5)).toBe(3);
        expect(extendDuration(4.25, 0)).toBe(4.25);
        expect(extendDuration(0, 15, 0.5)).toBe(0);
    });
});

describe("scaledDuration", () => {
    it("extends the level-scaled duration", () => {
        // Enrage's test curve: 1.2 at L2 → 6 s, then +15% (non-ticking) → 6.9 s.
        expect(scaledDuration("Enrage", 5, 2)).toBeCloseTo(6);
        expect(scaledDuration("Enrage", 5, 2, 15)).toBeCloseTo(6.9);
        // Ticking: 7 s at 0.5 s ticks +15% = 8.05 → 8.5 s.
        expect(scaledDuration("Enrage", 5, 3, 15, 0.5)).toBe(8.5);
    });

    it("uses only the given aspect's curve (none: factor 1)", () => {
        expect(scaledDuration("Enrage", 5, 3, 0, undefined, "slowDuration")).toBe(5);
    });
});
