// @vitest-environment node
import { describe, it, expect } from "vitest";
import {
    matchAscended,
    getSpellSchools,
    getAscendedClass,
    getAscendedSchools,
    classSchools,
    schoolLabel,
    ASCENDED_CLASSES,
    ASCENDED_CLASS_DEFS,
    ascendedClassFor,
    ascendedTitle,
    isAscendedClass,
    playerLook,
    playerAttackProjectile,
    playerSchools,
    schoolParents,
    type AscendedClass,
    type AscendedResource,
} from "./classes";
import { existsSync } from "node:fs";
import path from "node:path";
import type { PlayerName } from "@entities/Player/AssignClass";

// Pure config-factory logic for the class/ascended-class/school system. These
// are deterministic table lookups and combinatorics, so they're tested directly
// (no Phaser construction involved).

describe("matchAscended", () => {
    it("treats two arrays as equal regardless of order", () => {
        expect(matchAscended(["warrior", "cleric"], ["cleric", "warrior"])).toBe(true);
    });

    it("returns false for differing members", () => {
        expect(matchAscended(["warrior", "warrior"], ["warrior", "cleric"])).toBe(false);
    });
});

describe("getSpellSchools", () => {
    it("returns the base schools for a base class", () => {
        expect(getSpellSchools("mage")).toEqual(["fire", "frost", "arcane", "earth"]);
        expect(getSpellSchools("warrior")).toEqual(["arcane", "fire"]);
    });

    it("resolves ascended classes through getAscendedSchools", () => {
        // `knight` = warrior + warrior; should equal the ascended-school resolution.
        expect(getSpellSchools("knight")).toEqual(getAscendedSchools("knight"));
    });

    it("throws for an unknown class", () => {
        expect(() => getSpellSchools("dragoon" as never)).toThrow(
            "Error: Not a valid class or ascended class!"
        );
    });
});

describe("getAscendedClass", () => {
    it("maps a pair of base classes to their ascended class (order-independent)", () => {
        expect(getAscendedClass(["cleric", "warrior"])).toBe("paladin");
        expect(getAscendedClass(["warrior", "cleric"])).toBe("paladin");
    });

    it("maps a doubled base class to its pure ascension", () => {
        expect(getAscendedClass(["warrior", "warrior"])).toBe("knight");
        expect(getAscendedClass(["ranger", "ranger"])).toBe("hunter");
    });

    it("returns null when no ascended class matches", () => {
        expect(getAscendedClass(["mage", "warrior", "cleric"] as never)).toBeNull();
    });
});

describe("getAscendedSchools", () => {
    it("returns a sorted, de-duplicated school list", () => {
        const schools = getAscendedSchools("knight");
        // Sorted ascending.
        expect([...schools].sort()).toEqual(schools);
        // No duplicates.
        expect(new Set(schools).size).toBe(schools.length);
    });

    it("includes the primary and secondary base schools", () => {
        // knight = warrior + warrior; warrior's schools are arcane + fire.
        const schools = getAscendedSchools("knight");
        expect(schools).toContain("arcane");
        expect(schools).toContain("fire");
    });

    it("includes ascended-school combinations for mixed parents", () => {
        // paladin = cleric (light, fire) + warrior (arcane, fire).
        // light+arcane => smite, fire+fire => flare, light+fire => holy.
        const schools = getAscendedSchools("paladin");
        expect(schools).toContain("smite");
        expect(schools).toContain("flare");
        expect(schools).toContain("holy");
    });
});

describe("classSchools", () => {
    it("maps a player class name to its base schools", () => {
        expect(classSchools("Warrior")).toEqual(["arcane", "fire"]);
        expect(classSchools("Occultist")).toEqual(["frost", "dark"]);
    });
});

describe("schoolLabel", () => {
    it("capitalises a school name", () => {
        expect(schoolLabel("fire")).toBe("Fire");
    });
});

describe("ascended class table", () => {
    // docs/specs/ascension.md → Ascended classes.
    const SPEC: [AscendedClass, PlayerName, PlayerName, AscendedResource, string][] = [
        ["knight", "Warrior", "Warrior", "Rage", "knight"],
        ["paladin", "Cleric", "Warrior", "Mana", "paladin"],
        ["death knight", "Occultist", "Warrior", "Rage", "death-knight"],
        ["enchanter", "Mage", "Warrior", "Mana", "enchanter"],
        ["warden", "Ranger", "Warrior", "Energy", "warden"],
        ["priest", "Cleric", "Cleric", "Mana", "priest"],
        ["elementalist", "Cleric", "Mage", "Mana", "elementalist"],
        ["monk", "Cleric", "Occultist", "Energy", "monk"],
        ["druid", "Cleric", "Ranger", "Mana", "druid"],
        ["wizard", "Mage", "Mage", "Mana", "wizard"],
        ["warlock", "Mage", "Occultist", "Mana", "warlock"],
        ["conjurer", "Mage", "Ranger", "Mana", "conjurer"],
        ["necromancer", "Occultist", "Occultist", "Mana", "necromancer"],
        ["assassin", "Occultist", "Ranger", "Energy", "assassin"],
        ["hunter", "Ranger", "Ranger", "Energy", "hunter"],
    ];

    it("has all 15 ascended classes", () => {
        expect(ASCENDED_CLASSES).toHaveLength(15);
        expect([...ASCENDED_CLASSES].sort()).toEqual(SPEC.map(([cls]) => cls).sort());
    });

    it.each(SPEC)("%s = %s × %s, %s, sheet %s", (cls, a, b, resource, texture) => {
        expect(ascendedClassFor(a, b)).toBe(cls);
        expect(ascendedClassFor(b, a)).toBe(cls);
        expect(ASCENDED_CLASS_DEFS[cls]).toMatchObject({ resource, texture });
    });

    it("every texture is a committed sheet LoadScene registers (#645)", () => {
        ASCENDED_CLASSES.forEach((cls) => {
            const file = path.join(
                process.cwd(),
                "public/graphics/spritesheets/player",
                `${ASCENDED_CLASS_DEFS[cls].texture}.gif`
            );
            expect(existsSync(file)).toBe(true);
        });
    });

    it("validates ascended class strings", () => {
        expect(isAscendedClass("death knight")).toBe(true);
        expect(isAscendedClass("death-knight")).toBe(false);
        expect(isAscendedClass("Paladin")).toBe(false);
        expect(isAscendedClass(7)).toBe(false);
    });

    it("titles an ascended class", () => {
        expect(ascendedTitle("paladin")).toBe("Paladin");
        expect(ascendedTitle("death knight")).toBe("Death Knight");
    });
});

describe("ascended schools", () => {
    it("Priest (cleric × cleric) = light, fire, divine, holy, flare", () => {
        expect([...getAscendedSchools("priest")].sort()).toEqual(
            ["light", "fire", "divine", "holy", "flare"].sort()
        );
    });

    it("playerSchools: base schools until ascended, then the ascended class's", () => {
        expect(playerSchools("Warrior", null)).toEqual(["arcane", "fire"]);
        expect(playerSchools("Warrior", { class: "paladin", second: "Cleric" })).toEqual(
            getAscendedSchools("paladin")
        );
    });

    it("schoolParents: a combo school's two base schools, a base school twice", () => {
        expect(schoolParents("holy")).toEqual(["light", "fire"]);
        expect(schoolParents("fire")).toEqual(["fire", "fire"]);
    });

    it("lookups leave the tables unsorted (matchAscended sorts copies)", () => {
        getAscendedSchools("paladin");
        expect(schoolParents("holy")).toEqual(["light", "fire"]);
    });
});

describe("playerLook", () => {
    it("keeps the base class's sheet and resource when not ascended", () => {
        expect(playerLook("warrior", "Rage", null)).toEqual({
            texture: "warrior",
            resource_type: "Rage",
        });
    });

    it("uses the ascended class's sheet and resource when ascended", () => {
        expect(playerLook("warrior", "Rage", { class: "enchanter", second: "Mage" })).toEqual({
            texture: "enchanter",
            resource_type: "Mana",
        });
        expect(playerLook("mage", "Mana", { class: "warden", second: "Ranger" })).toEqual({
            texture: "warden",
            resource_type: "Energy",
        });
    });
});

describe("ascended auto-attacks", () => {
    it.each([
        ["knight", "melee", 40],
        ["paladin", "melee", 40],
        ["death knight", "melee", 40],
        ["monk", "melee", 40],
        ["assassin", "melee", 40],
        ["enchanter", "ranged", 80],
        ["priest", "ranged", 80],
        ["elementalist", "ranged", 80],
        ["druid", "ranged", 80],
        ["wizard", "ranged", 80],
        ["warlock", "ranged", 80],
        ["conjurer", "ranged", 80],
        ["necromancer", "ranged", 80],
        ["warden", "ranged", 120],
        ["hunter", "ranged", 120],
    ] as const)("%s explicitly uses %s attacks at %i px", (cls, type, range) => {
        expect(ASCENDED_CLASS_DEFS[cls].autoAttack).toEqual({ type, range });
        // Starting with or without a projectile cannot affect ascended delivery.
        for (const base of [undefined, { key: "base-arrow", speed: 500 }]) {
            const projectile = playerAttackProjectile(base, { class: cls, second: "Mage" });
            if (type === "ranged") expect(projectile).toMatchObject({ speed: 500 });
            else expect(projectile).toBeUndefined();
        }
    });

    it("preserves unascended attacks", () => {
        const arrow = { key: "multishot-effect", frame: 0, speed: 500 };
        expect(playerAttackProjectile(arrow, null)).toBe(arrow);
        expect(playerAttackProjectile(undefined, null)).toBeUndefined();
    });
});
