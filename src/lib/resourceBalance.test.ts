// @vitest-environment node
import { describe, expect, it } from "vitest";
import { SPELL_DEFS, SPELL_TYPES, spellCooldown } from "@/types/game";

// Explicit gameplay exceptions: weakening/displacement alone are intentionally absent.
const exceptions = [
    "Undertow",
    "BattleStomp",
    "BloodFurnace",
    "Charge",
    "Frostbolt",
    "Entangle",
    "Invocation",
    "Petrify",
    "PowerInfusion",
    "RaiseThrall",
    "SiphonSoul",
    "SnareTrap",
    "RimeAegis",
    "Verdict",
];

describe("resource cooldown policy", () => {
    it.each(SPELL_TYPES)("%s resolves consistently for each currency", (spell) => {
        const def = SPELL_DEFS[spell];
        expect(spellCooldown(def, "Mana")).toBe(def.cooldown);
        expect(spellCooldown(def, "rage")).toBe(def.cooldown);
        expect(spellCooldown(def, "Energy")).toBe(exceptions.includes(spell) ? def.cooldown : 0);
    });
    it("allows high-level trap chaining but leaves a one-second gap at L1", () => {
        expect(SPELL_DEFS.SnareTrap.cooldown).toBe(7);
        expect(spellCooldown(SPELL_DEFS.SnareTrap, "energy")).toBe(7);
    });
    it("retains Command cooldown independently of the energy Summon cooldown", () => {
        const command = SPELL_DEFS.SummonBeast.alternate!;
        expect(spellCooldown(command, "energy")).toBe(5);
        expect(spellCooldown(command, "mana")).toBe(5);
    });
});
