import { describe, it, expect } from "vitest";
import { CLASS_KITS, canLearn } from "./classKits";
import { SPELL_TYPES } from "@/types/game";
import type { PlayerName } from "@entities/Player/AssignClass";

describe("canLearn", () => {
    it.each(Object.keys(CLASS_KITS) as PlayerName[])("%s can learn its whole kit", (character) => {
        CLASS_KITS[character].forEach((spell) => expect(canLearn(character, spell)).toBe(true));
    });

    it("allows another class's spell in a shared school", () => {
        // Mana Shield: arcane, a Warrior school.
        expect(canLearn("Warrior", "ManaShield")).toBe(true);
    });

    it("refuses a spell outside the character's schools", () => {
        // Occultist (frost/dark) lost Fireball (fire).
        expect(canLearn("Occultist", "Fireball")).toBe(false);
        expect(canLearn("Mage", "Heal")).toBe(false);
    });

    it("refuses everything without a class", () => {
        SPELL_TYPES.forEach((spell) => expect(canLearn(null, spell)).toBe(false));
    });
});
