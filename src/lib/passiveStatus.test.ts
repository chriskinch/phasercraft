// @vitest-environment node
import { describe, it, expect } from "vitest";
import { ascendedClassFor } from "@/config/classes";
import type { PassiveType, SpellType } from "@/types/game";
import type { PlayerName } from "@entities/Player/AssignClass";
import {
    hasPassiveSchool,
    isPassiveInactive,
    passiveInactiveReason,
    passiveLearnToast,
    passiveSchool,
    passiveScrollKey,
    passiveScrollStacks,
    passiveScrollStatus,
} from "./passiveStatus";

// Mage schools: fire, frost, arcane, earth.
const mage = {
    character: "Mage" as PlayerName,
    ascension: null,
    learnedPassives: [] as PassiveType[],
    passiveLoadout: [null, null, null, null, null] as (PassiveType | null)[],
    abilityLoadout: ["Fireball", null, null, null, null] as (SpellType | null)[],
};

describe("passiveSchool", () => {
    it("is null for stat passives, the school for epics, the ability's school for legendaries", () => {
        expect(passiveSchool("Brawn")).toBeNull();
        expect(passiveSchool("Patience")).toBeNull();
        expect(passiveSchool("Kindling")).toBe("fire");
        expect(passiveSchool("Hunger")).toBe("dark");
        expect(passiveSchool("Explosive")).toBe("fire");
        expect(passiveSchool("Glutton")).toBe("dark");
    });
});

describe("hasPassiveSchool", () => {
    it("lets every class use stat passives", () => {
        expect(hasPassiveSchool({ character: "Warrior", ascension: null }, "Insight")).toBe(true);
        expect(hasPassiveSchool({ character: "Occultist", ascension: null }, "Brawn")).toBe(true);
    });

    it("gates epics and legendaries on the school", () => {
        expect(hasPassiveSchool(mage, "Kindling")).toBe(true);
        expect(hasPassiveSchool(mage, "Hunger")).toBe(false);
        expect(hasPassiveSchool(mage, "SoulTether")).toBe(false);
    });

    it("follows ascension: an Occultist ascended with Mage gains fire", () => {
        const occultist = { character: "Occultist" as const, ascension: null };
        expect(hasPassiveSchool(occultist, "Kindling")).toBe(false);
        const ascended = {
            character: "Occultist" as const,
            ascension: { class: ascendedClassFor("Occultist", "Mage"), second: "Mage" as const },
        };
        expect(hasPassiveSchool(ascended, "Kindling")).toBe(true);
    });
});

describe("passiveScrollStatus", () => {
    it("readable, not learned: learns and fills an empty passive slot", () => {
        expect(passiveScrollStatus(mage, "Kindling")).toEqual({
            state: "learn",
            readable: true,
            hint: "Learns Kindling and fills an empty passive slot.",
        });
    });

    it("readable with every slot full: just learns", () => {
        const full = {
            ...mage,
            passiveLoadout: ["Brawn", "Vigor", "Bulwark", "Insight", "Thrift"] as PassiveType[],
        };
        expect(passiveScrollStatus(full, "Kindling").hint).toBe(
            "Learns Kindling. Open Abilities to equip it."
        );
    });

    it("already learned: not readable", () => {
        const s = passiveScrollStatus({ ...mage, learnedPassives: ["Brawn"] }, "Brawn");
        expect(s).toEqual({
            state: "learned",
            readable: false,
            hint: "Already known — sell or dispel at the Arcanum.",
        });
    });

    it("off-school epic or legendary: not readable, names the school", () => {
        expect(passiveScrollStatus(mage, "Hunger")).toEqual({
            state: "offSchool",
            readable: false,
            hint: "Dark school only. Sell it or dispel it.",
        });
        expect(passiveScrollStatus(mage, "Glutton").state).toBe("offSchool");
    });

    it("learned wins over off-school", () => {
        const s = passiveScrollStatus({ ...mage, learnedPassives: ["Hunger"] }, "Hunger");
        expect(s.state).toBe("learned");
    });
});

describe("isPassiveInactive", () => {
    it("stat passives are always active", () => {
        expect(isPassiveInactive("Brawn", { ...mage, character: "Warrior" })).toBe(false);
    });

    it("an epic is active with its school and inactive without", () => {
        expect(passiveInactiveReason("Kindling", mage)).toBeNull();
        expect(passiveInactiveReason("Hunger", mage)).toBe("Needs the Dark school");
        expect(isPassiveInactive("Hunger", mage)).toBe(true);
    });

    it("a legendary needs its ability in the active loadout", () => {
        expect(isPassiveInactive("Explosive", mage)).toBe(false);
        expect(passiveInactiveReason("GlacialSpike", mage)).toBe("Requires Frostbolt equipped");
    });

    it("a legendary whose school is lacking reports the school first", () => {
        const loadout = {
            ...mage,
            abilityLoadout: ["SiphonSoul", null, null, null, null] as (SpellType | null)[],
        };
        expect(passiveInactiveReason("Glutton", loadout)).toBe("Needs the Dark school");
    });
});

describe("passiveScrollStacks", () => {
    it("lists held passives legendary → common, then by name, keyed apart from spell scrolls", () => {
        const stacks = passiveScrollStacks({
            Vigor: 1,
            Brawn: 2,
            KeenEye: 1,
            Radiance: 1,
            Kindling: 3,
            Explosive: 1,
        });
        expect(stacks.map((s) => s.passive)).toEqual([
            "Explosive",
            "Kindling",
            "Radiance",
            "KeenEye",
            "Brawn",
            "Vigor",
        ]);
        expect(stacks[1]).toEqual({ key: "passive_Kindling", passive: "Kindling", count: 3 });
        expect(passiveScrollKey("Brawn")).toBe("passive_Brawn");
    });

    it("drops empty stacks and unknown ids", () => {
        expect(
            passiveScrollStacks({ Brawn: 0, Nope: 2 } as Partial<Record<PassiveType, number>>)
        ).toEqual([]);
    });
});

describe("passiveLearnToast", () => {
    it("names the slot the read fills, or just the passive when the slots are full", () => {
        expect(passiveLearnToast(["Brawn", null, null, null, null], "Kindling")).toBe(
            "Learned Kindling — equipped in passive slot 2"
        );
        expect(
            passiveLearnToast(["Brawn", "Vigor", "Insight", "Bulwark", "Swiftness"], "Kindling")
        ).toBe("Learned Kindling");
    });
});
