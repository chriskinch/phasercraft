import { describe, it, expect } from "vitest";
import { CLASS_KITS, canLearn } from "./classKits";
import { SPELL_TYPES } from "@/types/game";
import type { PlayerName } from "@entities/Player/AssignClass";

describe("canLearn", () => {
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
