// @vitest-environment node
import { describe, it, expect, expectTypeOf } from "vitest";
import { ABILITY_SLOTS, PASSIVE_DEFS, PASSIVE_TYPES } from "@/types/game";
import type { PassiveType, SpellType } from "@/types/game";
import type { PlayerName } from "@entities/Player/AssignClass";
import type { AugmentId, AugmentParams, EpicAugmentId } from "@/types/augments";
import { resolvePassives, type PassiveResolverInput } from "./passives";
import {
    AUGMENT_IDS,
    AUGMENT_PARAMS,
    NO_SCHOOL_BONUSES,
    augmentParams,
    crimsonEngineMultiplier,
    reclaimHealBack,
    enrageBerserk,
    overcharge,
    overchargeDrainAmount,
    enrageKillExtension,
    focusCritExtension,
    hasAugment,
    isEpicAugment,
    schoolAugments,
    schoolBonuses,
    schoolDamageMultiplier,
    schoolCritBonus,
    summonStatsMultiplier,
} from "./augments";

const slots = <T>(...ids: (T | null)[]): (T | null)[] => [
    ...ids,
    ...Array<null>(ABILITY_SLOTS - ids.length).fill(null),
];

// A Mage (fire, frost, arcane, earth) with Fireball slotted; every passive in
// the loadout is learned.
const mage = (
    passives: PassiveType[],
    overrides: Partial<PassiveResolverInput> = {}
): PassiveResolverInput => ({
    character: "Mage" as PlayerName,
    ascension: null,
    abilityLoadout: slots<SpellType>("Fireball"),
    passiveLoadout: slots(...passives),
    learnedPassives: passives,
    ...overrides,
});

const augmentsOf = (input: PassiveResolverInput) => resolvePassives(input).augments;

describe("AUGMENT_PARAMS", () => {
    it("has params for exactly the augments of the epic and legendary passives", () => {
        const used = PASSIVE_TYPES.flatMap((id) => {
            const def = PASSIVE_DEFS[id];
            return def.tier === "epic" || def.tier === "legendary" ? [def.augment] : [];
        });
        expect(new Set(used).size).toBe(used.length);
        expect([...AUGMENT_IDS].sort()).toEqual([...used].sort());
        expect(AUGMENT_IDS).toHaveLength(60);
    });

    it("marks exactly the epic passives' augments as school-wide", () => {
        const epics = PASSIVE_TYPES.flatMap((id) => {
            const def = PASSIVE_DEFS[id];
            return def.tier === "epic" ? [def.augment] : [];
        });
        expect(AUGMENT_IDS.filter(isEpicAugment).sort()).toEqual(epics.sort());
    });

    it("carries the catalogue numbers (placeholders)", () => {
        expect(AUGMENT_PARAMS.leyline).toEqual({ cooldownCutSec: 0.5 });
        expect(AUGMENT_PARAMS.radiance).toEqual({ shieldMaxHpPct: 10 });
        expect(AUGMENT_PARAMS.devotion).toEqual({
            damageReductionPct: 3,
            durationSec: 3,
            maxStacks: 3,
        });
        expect(AUGMENT_PARAMS.kindling).toEqual({ burnDurationSec: 2, burnTickDamage: 20 });
        expect(AUGMENT_PARAMS.deepChill).toEqual({
            schoolSlowStrengthPct: 40,
            schoolSlowDurationPct: 50,
        });
        expect(AUGMENT_PARAMS.gravePact).toEqual({ minionDurationPct: 25, killExtendSec: 0.25 });
        expect(AUGMENT_PARAMS.resonance).toEqual({ schoolCostReductionPct: 15 });
        expect(AUGMENT_PARAMS.stonehide).toEqual({ shieldMaxHpPct: 5 });
        expect(AUGMENT_PARAMS.rootbound).toEqual({
            schoolRootDurationPct: 30,
            schoolSummonStatsPct: 20,
        });
        expect(AUGMENT_PARAMS.innerBlaze).toEqual({
            schoolBoonDurationPct: 25,
            schoolDamagePct: 10,
        });
        expect(AUGMENT_PARAMS.explosive).toEqual({ splashPct: 60, splashRadius: 70 });
        expect(AUGMENT_PARAMS.glacialSpike).toEqual({ throughPx: 200 });
        expect(AUGMENT_PARAMS.frozenSolid).toEqual({ freezeSec: 1 });
        expect(AUGMENT_PARAMS.legion).toEqual({
            minionsPerCorpse: 2,
            minionCap: 8,
            durationReductionPct: 30,
        });
    });

    it("declares no school-wide bonus until an epic's story wires it into combat", () => {
        const epics = AUGMENT_IDS.filter(isEpicAugment);
        for (const id of epics) {
            // Inner Blaze (#910) wires fire damage and fire boon duration.
            if (id !== "innerBlaze") {
                expect(AUGMENT_PARAMS[id].schoolDamagePct, id).toBeUndefined();
                expect(AUGMENT_PARAMS[id].schoolBoonDurationPct, id).toBeUndefined();
            }
            // Resonance (#907) wires the cost seam (Spell's cost, the cards).
            if (id !== "resonance") {
                expect(AUGMENT_PARAMS[id].schoolCostReductionPct, id).toBeUndefined();
            }
            // Rootbound (#915) wires the root seam and the summon stats hook.
            if (id !== "rootbound") {
                expect(AUGMENT_PARAMS[id].schoolRootDurationPct, id).toBeUndefined();
                expect(AUGMENT_PARAMS[id].schoolSummonStatsPct, id).toBeUndefined();
            }
            // Deep Chill (#913) wires the slow seam (Frostbolt's slow).
            if (id !== "deepChill") {
                expect(AUGMENT_PARAMS[id].schoolSlowStrengthPct, id).toBeUndefined();
                expect(AUGMENT_PARAMS[id].schoolSlowDurationPct, id).toBeUndefined();
            }
        }
    });
});

describe("hasAugment", () => {
    it("is true for an active epic and legendary", () => {
        const augments = augmentsOf(mage(["Kindling", "Explosive"]));
        expect(hasAugment(augments, "kindling")).toBe(true);
        expect(hasAugment(augments, "explosive")).toBe(true);
    });

    it("is false for an augment that isn't equipped", () => {
        expect(hasAugment(augmentsOf(mage(["Kindling"])), "innerBlaze")).toBe(false);
        expect(hasAugment(augmentsOf(mage([])), "kindling")).toBe(false);
    });

    it("is false for a legendary whose ability isn't slotted", () => {
        const augments = augmentsOf(
            mage(["Explosive"], { abilityLoadout: slots<SpellType>("Frostbolt") })
        );
        expect(hasAugment(augments, "explosive")).toBe(false);
    });

    it("is false for an epic of a school the character lacks", () => {
        // Hunger is dark; a Mage has no dark school.
        expect(hasAugment(augmentsOf(mage(["Hunger"])), "hunger")).toBe(false);
    });

    it("turns on when the missing ability is slotted", () => {
        const off = mage(["Explosive"], { abilityLoadout: slots<SpellType>() });
        expect(hasAugment(augmentsOf(off), "explosive")).toBe(false);
        const on = { ...off, abilityLoadout: slots<SpellType>("Fireball") };
        expect(hasAugment(augmentsOf(on), "explosive")).toBe(true);
    });
});

describe("augmentParams", () => {
    it("returns the params of an active augment and null for an inactive one", () => {
        const active = augmentsOf(mage(["Explosive"]));
        expect(augmentParams(active, "explosive")).toEqual({ splashPct: 60, splashRadius: 70 });
        const inactive = augmentsOf(
            mage(["Explosive"], { abilityLoadout: slots<SpellType>("Frostbolt") })
        );
        expect(augmentParams(inactive, "explosive")).toBeNull();
    });

    it("is typed per id", () => {
        expectTypeOf(augmentParams([], "explosive")).toEqualTypeOf<Readonly<{
            splashPct: number;
            splashRadius: number;
        }> | null>();
        expectTypeOf(augmentParams([], "legion")).toEqualTypeOf<AugmentParams<"legion"> | null>();
        expectTypeOf<NonNullable<ReturnType<typeof augmentParams<"cyclone">>>>().toHaveProperty(
            "spins"
        );
        expectTypeOf<NonNullable<ReturnType<typeof augmentParams<"cyclone">>>>().not.toHaveProperty(
            "splashPct"
        );
        expectTypeOf<"notAnAugment">().not.toMatchTypeOf<AugmentId>();
    });
});

describe("schoolAugments", () => {
    it("lists the active epic augments of the school, not legendaries", () => {
        const augments = augmentsOf(mage(["Kindling", "InnerBlaze", "DeepChill", "Explosive"]));
        expect(schoolAugments(augments, "fire")).toEqual(["kindling", "innerBlaze"]);
        expect(schoolAugments(augments, "frost")).toEqual(["deepChill"]);
        expect(schoolAugments(augments, "arcane")).toEqual([]);
        expectTypeOf(schoolAugments(augments, "fire")).toEqualTypeOf<EpicAugmentId[]>();
    });

    it("matches the school exactly: a fire epic is not a flare (fire × fire) one", () => {
        const augments = augmentsOf(mage(["Kindling", "InnerBlaze"]));
        expect(schoolAugments(augments, "flare")).toEqual([]);
        expect(schoolAugments(augments, "lava")).toEqual([]);
    });

    it("leaves out an inactive epic", () => {
        // Hunger is dark; a Mage has no dark school.
        expect(schoolAugments(augmentsOf(mage(["Hunger"])), "dark")).toEqual([]);
    });
});

describe("schoolBonuses", () => {
    // A table where Kindling also declares fire bonuses, to show summing.
    const params = {
        ...AUGMENT_PARAMS,
        kindling: { ...AUGMENT_PARAMS.kindling, schoolDamagePct: 5, schoolBoonDurationPct: 10 },
    };

    it("is none for fire without Inner Blaze (Kindling declares none)", () => {
        const augments = augmentsOf(mage(["Kindling"]));
        expect(schoolBonuses(augments, "fire")).toEqual(NO_SCHOOL_BONUSES);
    });

    // Inner Blaze (#910): fire boons last 25% longer; fire damage +10%.
    it("gives fire the Inner Blaze bonuses with the shipped params", () => {
        const augments = augmentsOf(mage(["InnerBlaze"]));
        expect(schoolBonuses(augments, "fire")).toEqual({
            ...NO_SCHOOL_BONUSES,
            damagePct: 10,
            boonDurationPct: 25,
        });
        expect(schoolDamageMultiplier(schoolBonuses(augments, "fire"))).toBeCloseTo(1.1);
        expect(schoolDamageMultiplier(NO_SCHOOL_BONUSES)).toBe(1);
    });

    it("sums the active epics of the spell's school", () => {
        const augments = augmentsOf(mage(["Kindling", "InnerBlaze"]));
        expect(schoolBonuses(augments, "fire", params)).toEqual({
            ...NO_SCHOOL_BONUSES,
            damagePct: 15,
            boonDurationPct: 35,
        });
    });

    // Resonance (#907): arcane spells cost 15% less.
    it("gives arcane the Resonance cost reduction, and only arcane", () => {
        const augments = augmentsOf(mage(["Resonance"]));
        expect(schoolBonuses(augments, "arcane")).toEqual({
            ...NO_SCHOOL_BONUSES,
            costReductionPct: 15,
        });
        // Combo schools with an arcane parent are their own schools.
        for (const school of ["fire", "lightning", "time", "beam", "shadow"] as const) {
            expect(schoolBonuses(augments, school), school).toEqual(NO_SCHOOL_BONUSES);
        }
        // A Cleric (light, fire) has no arcane school: Resonance is inactive.
        const offSchool = mage(["Resonance"], { character: "Cleric" as PlayerName });
        expect(schoolBonuses(augmentsOf(offSchool), "arcane")).toEqual(NO_SCHOOL_BONUSES);
    });

    // Deep Chill (#913): frost slows 40% stronger, 50% longer.
    it("gives frost the Deep Chill slow bonuses, and only frost", () => {
        const augments = augmentsOf(mage(["DeepChill"]));
        expect(schoolBonuses(augments, "frost")).toEqual({
            ...NO_SCHOOL_BONUSES,
            slowStrengthPct: 40,
            slowDurationPct: 50,
        });
        for (const school of ["fire", "ice", "cryo", "water"] as const) {
            expect(schoolBonuses(augments, school), school).toEqual(NO_SCHOOL_BONUSES);
        }
        // A Ranger (arcane, earth) has no frost school: Deep Chill is inactive.
        const offSchool = mage(["DeepChill"], { character: "Ranger" as PlayerName });
        expect(schoolBonuses(augmentsOf(offSchool), "frost")).toEqual(NO_SCHOOL_BONUSES);
    });

    // Brittle (#914): +15 crit chance vs slowed enemies with frost spells.
    it("gives frost the Brittle slowed-target crit chance, and only frost", () => {
        const augments = augmentsOf(mage(["Brittle"]));
        expect(schoolBonuses(augments, "frost")).toEqual({
            ...NO_SCHOOL_BONUSES,
            slowedCritChance: 15,
        });
        for (const school of ["fire", "ice", "cryo", "water", "time"] as const) {
            expect(schoolBonuses(augments, school), school).toEqual(NO_SCHOOL_BONUSES);
        }
        // Stacks with Deep Chill (both frost epics).
        expect(schoolBonuses(augmentsOf(mage(["Brittle", "DeepChill"])), "frost")).toEqual({
            ...NO_SCHOOL_BONUSES,
            slowStrengthPct: 40,
            slowDurationPct: 50,
            slowedCritChance: 15,
        });
        // A Ranger (arcane, earth) has no frost school: Brittle is inactive.
        const offSchool = mage(["Brittle"], { character: "Ranger" as PlayerName });
        expect(schoolBonuses(augmentsOf(offSchool), "frost")).toEqual(NO_SCHOOL_BONUSES);
    });

    // Hunger (#917): dark health costs −25%; dark spell hits heal 10%.
    it("gives dark the Hunger health-cost cut and lifesteal, and only dark", () => {
        const occultist = (passives: PassiveType[], character = "Occultist") =>
            mage(passives, { character: character as PlayerName });
        const augments = augmentsOf(occultist(["Hunger"]));
        expect(schoolBonuses(augments, "dark")).toEqual({
            ...NO_SCHOOL_BONUSES,
            healthCostReductionPct: 25,
            lifestealPct: 10,
        });
        // Combo schools with a dark parent (death is dark + dark) are their own.
        for (const school of ["frost", "blood", "death", "undead", "shadow", "ki"] as const) {
            expect(schoolBonuses(augments, school), school).toEqual(NO_SCHOOL_BONUSES);
        }
        // Stacks with Grave Pact (which declares no school bonus).
        expect(schoolBonuses(augmentsOf(occultist(["Hunger", "GravePact"])), "dark")).toEqual(
            schoolBonuses(augments, "dark")
        );
        // A Mage (fire, frost, arcane, earth) has no dark school: Hunger is inactive.
        const offSchool = occultist(["Hunger"], "Mage");
        expect(schoolBonuses(augmentsOf(offSchool), "dark")).toEqual(NO_SCHOOL_BONUSES);
    });

    // Rootbound (#915): earth roots last 30% longer; earth summons +20% stats.
    it("gives earth the Rootbound root and summon bonuses, and only earth", () => {
        const augments = augmentsOf(mage(["Rootbound"]));
        expect(schoolBonuses(augments, "earth")).toEqual({
            ...NO_SCHOOL_BONUSES,
            rootDurationPct: 30,
            summonStatsPct: 20,
        });
        expect(summonStatsMultiplier(schoolBonuses(augments, "earth"))).toBeCloseTo(1.2);
        expect(summonStatsMultiplier(NO_SCHOOL_BONUSES)).toBe(1);
        // Combo schools with an earth parent are their own schools.
        for (const school of [
            "nature",
            "lava",
            "stone",
            "fortify",
            "obsidian",
            "poison",
            "dark",
        ] as const) {
            expect(schoolBonuses(augments, school), school).toEqual(NO_SCHOOL_BONUSES);
        }
        // A Warrior (arcane, fire) has no earth school: Rootbound is inactive.
        const offSchool = mage(["Rootbound"], { character: "Warrior" as PlayerName });
        expect(schoolBonuses(augmentsOf(offSchool), "earth")).toEqual(NO_SCHOOL_BONUSES);
    });

    it("skips other schools, combo schools and inactive epics", () => {
        const augments = augmentsOf(mage(["InnerBlaze"]));
        expect(schoolBonuses(augments, "frost", params)).toEqual(NO_SCHOOL_BONUSES);
        expect(schoolBonuses(augments, "flare", params)).toEqual(NO_SCHOOL_BONUSES);
        for (const school of ["arcane", "light", "flare", "blood", "water", "holy"] as const) {
            expect(schoolBonuses(augments, school), school).toEqual(NO_SCHOOL_BONUSES);
        }
        // A Ranger (arcane, earth) has no fire school: Inner Blaze is inactive.
        const offSchool = mage(["InnerBlaze"], { character: "Ranger" as PlayerName });
        expect(schoolBonuses(augmentsOf(offSchool), "fire", params)).toEqual(NO_SCHOOL_BONUSES);
    });
});

describe("schoolCritBonus", () => {
    const bonuses = { ...NO_SCHOOL_BONUSES, slowedCritChance: 15 };

    it("adds the slowed-target crit chance only while the target is slowed", () => {
        expect(schoolCritBonus(bonuses, { isSlowed: () => true })).toBe(15);
        expect(schoolCritBonus(bonuses, { isSlowed: () => false })).toBe(0);
    });

    it("adds nothing without a target, a slowable target or a bonus", () => {
        expect(schoolCritBonus(bonuses, undefined)).toBe(0);
        expect(schoolCritBonus(bonuses, {})).toBe(0);
        expect(schoolCritBonus(NO_SCHOOL_BONUSES, { isSlowed: () => true })).toBe(0);
    });
});

describe("focusCritExtension", () => {
    const { extendSec, maxExtendSec } = AUGMENT_PARAMS.tunnelVision;
    it("steps by extendSec up to the cap, and is 0 without the augment", () => {
        expect(focusCritExtension(["tunnelVision"], 0)).toBe(extendSec);
        expect(focusCritExtension(["tunnelVision"], maxExtendSec - 0.2)).toBeCloseTo(0.2);
        expect(focusCritExtension(["tunnelVision"], maxExtendSec)).toBe(0);
        expect(focusCritExtension(["afterimage"], 0)).toBe(0);
    });
});

describe("enrageBerserk", () => {
    const { healthThresholdPct, bonusMultiplier } = AUGMENT_PARAMS.berserk;
    it("doubles below the threshold, ×1 at/above, always no regen; null without it", () => {
        expect(enrageBerserk(["berserk"], healthThresholdPct - 1)).toEqual({
            multiplier: bonusMultiplier,
            regen: false,
        });
        expect(enrageBerserk(["berserk"], healthThresholdPct)?.multiplier).toBe(1);
        expect(enrageBerserk(["berserk"], 100)?.regen).toBe(false);
        expect(enrageBerserk(["bloodlust"], 10)).toBeNull();
    });
});

describe("enrageKillExtension", () => {
    const { extendSec, maxExtendSec } = AUGMENT_PARAMS.bloodlust;
    it("steps by extendSec up to the cap, and is 0 without the augment", () => {
        expect(enrageKillExtension(["bloodlust"], 0)).toBe(extendSec);
        expect(enrageKillExtension(["bloodlust"], maxExtendSec - 0.4)).toBeCloseTo(0.4);
        expect(enrageKillExtension(["bloodlust"], maxExtendSec)).toBe(0);
        expect(enrageKillExtension(["berserk"], 0)).toBe(0);
    });
});

describe("crimsonEngineMultiplier", () => {
    it("is x1.2 with the augment while the furnace burns, else x1", () => {
        expect(crimsonEngineMultiplier(["crimsonEngine"], true)).toBeCloseTo(1.2);
        expect(crimsonEngineMultiplier(["crimsonEngine"], false)).toBe(1);
        expect(crimsonEngineMultiplier(["reclaim"], true)).toBe(1);
        expect(crimsonEngineMultiplier(["crimsonEngine", "reclaim"], true)).toBeCloseTo(1.2);
    });
});

describe("overcharge", () => {
    it("×1.5 bonuses and the HP drain with the augment; neutral without", () => {
        expect(overcharge(["overcharge"])).toEqual({ multiplier: 1.5, drainPctPerSec: 3 });
        expect(overcharge(["sharedPower"])).toEqual({ multiplier: 1, drainPctPerSec: 0 });
    });
    it("drain is a rounded-up share of max HP and never lethal", () => {
        expect(overchargeDrainAmount(100, 100, 3)).toBe(3);
        expect(overchargeDrainAmount(100, 101, 3)).toBe(4);
        expect(overchargeDrainAmount(2, 100, 3)).toBe(1);
        expect(overchargeDrainAmount(1, 100, 3)).toBe(0);
    });
});

describe("reclaimHealBack", () => {
    it("heals back healBackPct of the health spent over durationSec", () => {
        expect(reclaimHealBack(["reclaim"], 180)).toEqual({ amount: 90, durationSec: 5 });
        expect(reclaimHealBack(["reclaim", "crimsonEngine"], 100)?.amount).toBe(50);
    });
    it("is null without the augment or nothing spent", () => {
        expect(reclaimHealBack(["crimsonEngine"], 180)).toBeNull();
        expect(reclaimHealBack(["reclaim"], 0)).toBeNull();
    });
});
