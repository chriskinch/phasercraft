// @vitest-environment node
import { describe, it, expect } from "vitest";
import { ascendedClassFor } from "@/config/classes";
import { ABILITY_SLOTS } from "@/types/game";
import type { PassiveType, SpellType } from "@/types/game";
import type { PlayerName } from "@entities/Player/AssignClass";
import {
    PASSIVE_SLOT_LEVELS,
    firstOpenPassiveSlot,
    fitPassiveLoadout,
    hasPassiveSchool,
    isPassiveInactive,
    passiveInactiveReason,
    passiveLearnToast,
    passiveSchool,
    passiveScrollKey,
    passiveShownInPicker,
    passiveScrollStacks,
    passiveScrollStatus,
    passiveSlotLevel,
    unlockedPassiveSlots,
} from "./passiveStatus";

// Mage schools: fire, frost, arcane, earth. Level 50: every passive slot open.
const mage = {
    character: "Mage" as PlayerName,
    ascension: null,
    learnedPassives: [] as PassiveType[],
    passiveLoadout: [null, null, null, null, null] as (PassiveType | null)[],
    abilityLoadout: ["Fireball", null, null, null, null] as (SpellType | null)[],
    level: 50,
};

describe("passive slot unlocks (F8)", () => {
    it("has one unlock level per slot, rising", () => {
        expect(PASSIVE_SLOT_LEVELS).toHaveLength(ABILITY_SLOTS);
        expect([...PASSIVE_SLOT_LEVELS].sort((a, b) => a - b)).toEqual(PASSIVE_SLOT_LEVELS);
        expect(passiveSlotLevel(0)).toBe(PASSIVE_SLOT_LEVELS[0]);
        expect(passiveSlotLevel(4)).toBe(PASSIVE_SLOT_LEVELS[4]);
    });

    it.each([
        [1, 0],
        [9, 0],
        [10, 1],
        [19, 1],
        [20, 2],
        [29, 2],
        [30, 3],
        [49, 4],
        [50, 5],
        [100, 5],
    ])("level %i opens %i slots", (level, open) => {
        expect(unlockedPassiveSlots(level)).toBe(open);
    });

    it("opens none for a missing level", () => {
        expect(unlockedPassiveSlots(NaN)).toBe(0);
    });

    it("finds the first empty unlocked slot, or -1", () => {
        const loadout: (PassiveType | null)[] = ["Brawn", null, null, null, null];
        expect(firstOpenPassiveSlot(loadout, 25)).toBe(1);
        expect(firstOpenPassiveSlot(loadout, 10)).toBe(-1);
        expect(firstOpenPassiveSlot([null, null, null, null, null], 5)).toBe(-1);
        expect(firstOpenPassiveSlot(["Brawn", "Vigor", null, null, null], 29)).toBe(-1);
    });
});

describe("fitPassiveLoadout", () => {
    it("leaves a loadout that fits untouched", () => {
        const loadout: (PassiveType | null)[] = [null, "Brawn", null, null, null];
        expect(fitPassiveLoadout(loadout, 25)).toEqual(loadout);
    });

    it("moves passives from locked slots into the lowest unlocked slots, in order", () => {
        expect(fitPassiveLoadout([null, "Brawn", null, "Vigor", null], 25)).toEqual([
            "Brawn",
            "Vigor",
            null,
            null,
            null,
        ]);
    });

    it("unslots the passives that don't fit", () => {
        expect(fitPassiveLoadout(["Brawn", "Vigor", "Insight", "Bulwark", null], 20)).toEqual([
            "Brawn",
            "Vigor",
            null,
            null,
            null,
        ]);
        expect(fitPassiveLoadout(["Brawn", null, null, null, "Vigor"], 5)).toEqual([
            null,
            null,
            null,
            null,
            null,
        ]);
    });

    it("doesn't mutate its input", () => {
        const loadout: (PassiveType | null)[] = [null, null, "Brawn", null, null];
        fitPassiveLoadout(loadout, 10);
        expect(loadout).toEqual([null, null, "Brawn", null, null]);
    });
});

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

    it("readable with only locked slots free: just learns", () => {
        expect(passiveScrollStatus({ ...mage, level: 9 }, "Kindling").hint).toBe(
            "Learns Kindling. Open Abilities to equip it."
        );
        const oneFull = {
            ...mage,
            level: 10,
            passiveLoadout: ["Brawn", null, null, null, null] as (PassiveType | null)[],
        };
        expect(passiveScrollStatus(oneFull, "Kindling").hint).toBe(
            "Learns Kindling. Open Abilities to equip it."
        );
        expect(passiveScrollStatus({ ...oneFull, level: 20 }, "Kindling").hint).toBe(
            "Learns Kindling and fills an empty passive slot."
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
    it("names the slot the read fills, or points to Abilities when the slots are full", () => {
        expect(passiveLearnToast(["Brawn", null, null, null, null], 50, "Kindling")).toBe(
            "Learned Kindling — equipped in passive slot 2"
        );
        expect(
            passiveLearnToast(["Brawn", "Vigor", "Insight", "Bulwark", "Swiftness"], 50, "Kindling")
        ).toBe("Learned Kindling — open Abilities to equip");
    });

    it("treats locked slots as not free", () => {
        expect(passiveLearnToast([null, null, null, null, null], 9, "Kindling")).toBe(
            "Learned Kindling — open Abilities to equip"
        );
        expect(passiveLearnToast(["Brawn", null, null, null, null], 10, "Kindling")).toBe(
            "Learned Kindling — open Abilities to equip"
        );
        expect(passiveLearnToast(["Brawn", null, null, null, null], 20, "Kindling")).toBe(
            "Learned Kindling — equipped in passive slot 2"
        );
    });
});

describe("passiveShownInPicker", () => {
    const none = { allSchools: false, needsAbility: false };
    const shown = (id: PassiveType, filters = none, ctx = mage) =>
        passiveShownInPicker(id, ctx, filters);

    it("shows universal and in-school passives, and legendaries whose ability is equipped", () => {
        expect(shown("Brawn")).toBe(true);
        expect(shown("Kindling")).toBe(true);
        expect(shown("Explosive")).toBe(true);
    });

    it("hides off-school passives unless allSchools is on", () => {
        expect(shown("Radiance")).toBe(false);
        expect(shown("Radiance", { allSchools: false, needsAbility: true })).toBe(false);
        expect(shown("Radiance", { allSchools: true, needsAbility: false })).toBe(true);
    });

    it("hides legendaries whose ability isn't equipped unless needsAbility is on", () => {
        expect(shown("GlacialSpike")).toBe(false);
        expect(shown("GlacialSpike", { allSchools: true, needsAbility: false })).toBe(false);
        expect(shown("GlacialSpike", { allSchools: false, needsAbility: true })).toBe(true);
    });

    it("always shows equipped passives", () => {
        const ctx = { ...mage, passiveLoadout: ["Radiance", "GlacialSpike", null, null, null] };
        expect(shown("Radiance", none, ctx as typeof mage)).toBe(true);
        expect(shown("GlacialSpike", none, ctx as typeof mage)).toBe(true);
    });
});
