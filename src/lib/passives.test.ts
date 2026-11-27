// @vitest-environment node
import { describe, it, expect } from "vitest";
import { ascendedClassFor } from "@/config/classes";
import type { Ascension } from "@/config/classes";
import { ABILITY_SLOTS, PASSIVE_DEFS } from "@/types/game";
import type { PassiveDef, PassiveType, PlayerStats, SpellType } from "@/types/game";
import type { PlayerName } from "@entities/Player/AssignClass";
import { hasPassiveSchool } from "./passiveStatus";
import {
    applyPassiveStats,
    ccDurationMultFor,
    PASSIVE_TOTAL_ORDER,
    passiveTotals,
    passiveTotalsFrom,
    resolvePassives,
    withPassiveStats,
    type PassiveResolverInput,
} from "./passives";

type PassiveDefTier = PassiveDef["tier"];

const slots = <T>(...ids: (T | null)[]): (T | null)[] => [
    ...ids,
    ...Array<null>(ABILITY_SLOTS - ids.length).fill(null),
];

// A Mage (fire, frost, arcane, earth) with Fireball slotted; everything in the
// loadout is learned unless a test says otherwise.
const mage = (
    passives: (PassiveType | null)[],
    overrides: Partial<PassiveResolverInput> = {}
): PassiveResolverInput => ({
    character: "Mage" as PlayerName,
    ascension: null,
    abilityLoadout: slots<SpellType>("Fireball"),
    passiveLoadout: slots(...passives),
    learnedPassives: passives.filter((id): id is PassiveType => id !== null),
    ...overrides,
});

describe("resolvePassives", () => {
    it("is empty with no passives equipped", () => {
        expect(resolvePassives(mage([]))).toEqual({
            stats: {},
            mods: {},
            augments: [],
            inactive: [],
        });
    });

    it("sums distinct passives: existing stats in `stats`, the new keys in `mods`", () => {
        // Brawn +5% AP · Warrior's Grit +8% AP +3% HP · Assassin +5 crit +20% crit dmg
        // · Stoneskin +8% def +5% CCR · Kindling (fire epic) +10% MP.
        const resolved = resolvePassives(
            mage(["Brawn", "WarriorsGrit", "Assassin", "Stoneskin", "Kindling"])
        );
        expect(resolved.stats).toEqual({
            attack_power: 13,
            health_max: 3,
            critical_chance: 5,
            defence: 8,
            magic_power: 10,
        });
        expect(resolved.mods).toEqual({ crit_damage: 20, cc_reduction: 5 });
        expect(resolved.inactive).toEqual([]);
    });

    it("counts each passive once (unique by id), and ignores unlearned ones", () => {
        const resolved = resolvePassives(
            mage(["Brawn", "Brawn", "Insight"], { learnedPassives: ["Brawn"] })
        );
        expect(resolved.stats).toEqual({ attack_power: 5 });
    });

    it("lists the augments of active epics and legendaries, in slot order", () => {
        const resolved = resolvePassives(mage(["Explosive", "Brawn", "Kindling"]));
        expect(resolved.augments).toEqual(["explosive", "kindling"]);
        expect(resolved.stats).toEqual({ magic_power: 16, attack_power: 5 });
    });

    it("has no cap: five big passives stack in full", () => {
        const resolved = resolvePassives(
            mage(["Brawn", "WarriorsGrit", "BattleTrance", "VampiricEdge", "Resonance"])
        );
        // 5 + 8 + 10 + 8 + 8
        expect(resolved.stats.attack_power).toBe(39);
        // Vampiric Edge's lifesteal is a new key: summed in mods, not applied.
        expect(resolved.mods).toEqual({ lifesteal: 3 });
    });

    it("excludes a legendary whose ability isn't in the loadout", () => {
        const resolved = resolvePassives(
            mage(["Explosive", "Brawn"], { abilityLoadout: slots<SpellType>("Frostbolt") })
        );
        expect(resolved.inactive).toEqual(["Explosive"]);
        expect(resolved.stats).toEqual({ attack_power: 5 });
        expect(resolved.augments).toEqual([]);
    });

    it("excludes epics and legendaries of a school the character lost (ascension respec)", () => {
        const lost: Ascension = {
            class: ascendedClassFor("Occultist", "Ranger"),
            second: "Ranger",
        };
        const occultist = { character: "Occultist" as PlayerName, ascension: lost };
        expect(hasPassiveSchool(occultist, "Kindling")).toBe(false);

        const resolved = resolvePassives(
            mage(["Kindling", "Explosive", "Vigor"], { ...occultist })
        );
        expect(resolved.inactive).toEqual(["Kindling", "Explosive"]);
        expect(resolved.stats).toEqual({ health_max: 6 });
        expect(resolved.mods).toEqual({});
        expect(resolved.augments).toEqual([]);
    });
});

describe("applyPassiveStats", () => {
    const total: PlayerStats = {
        attack_power: 200,
        magic_power: 100,
        critical_chance: 10,
        health_max: 1000,
        attack_speed: 1,
        resource_type: "mana",
    };

    it("applies percent bonuses to the total, and crit chance as points", () => {
        const next = applyPassiveStats(total, {
            attack_power: 13,
            health_max: 6,
            critical_chance: 5,
        });
        expect(next.attack_power).toBeCloseTo(226);
        expect(next.health_max).toBeCloseTo(1060);
        expect(next.critical_chance).toBe(15);
        expect(next.magic_power).toBe(100);
        expect(next.resource_type).toBe("mana");
    });

    it("shrinks the interval stats (attack speed: lower is faster)", () => {
        expect(applyPassiveStats(total, { attack_speed: 10 }).attack_speed).toBeCloseTo(0.9);
    });

    it("is pure, skips stats the player lacks, and returns the input when nothing applies", () => {
        const next = applyPassiveStats(total, { attack_power: 10, defence: 6 });
        expect(total.attack_power).toBe(200);
        expect(next).not.toHaveProperty("defence");
        expect(applyPassiveStats(total, {})).toBe(total);
    });

    it("withPassiveStats applies only the active passives", () => {
        const input = mage(["Brawn", "Explosive"], {
            abilityLoadout: slots<SpellType>("Frostbolt"),
        });
        const next = withPassiveStats(total, input);
        expect(next.attack_power).toBeCloseTo(210);
        expect(next.magic_power).toBe(100);
    });
});

describe("ccDurationMultFor (S5: CC reduction)", () => {
    it("is 1 with no CC reduction equipped", () => {
        expect(ccDurationMultFor(mage([]))).toBe(1);
        expect(ccDurationMultFor(mage(["Brawn"]))).toBe(1);
    });

    it("Stoneskin and Iron Will each shorten control by their CC reduction", () => {
        expect(resolvePassives(mage(["Stoneskin"])).mods.cc_reduction).toBe(5);
        expect(ccDurationMultFor(mage(["Stoneskin"]))).toBeCloseTo(0.95);
        expect(resolvePassives(mage(["IronWill"])).mods.cc_reduction).toBe(15);
        expect(ccDurationMultFor(mage(["IronWill"]))).toBeCloseTo(0.85);
    });

    it("stacks both additively (5 + 15 = 20%)", () => {
        expect(ccDurationMultFor(mage(["Stoneskin", "IronWill"]))).toBeCloseTo(0.8);
    });

    it("ignores an unlearned passive", () => {
        expect(ccDurationMultFor(mage(["IronWill"], { learnedPassives: [] }))).toBe(1);
    });
});

describe("passiveTotals (F9: Character screen)", () => {
    it("is empty with no passive-only stats equipped", () => {
        expect(passiveTotals(mage([]))).toEqual([]);
        expect(passiveTotals(mage(["Brawn", "Kindling"]))).toEqual([]);
    });

    it("stacks the totals of several passives, in screen order, zero rows left out", () => {
        // Stoneskin 5% CCR · Iron Will 15% CCR · Arcane Flow 6% CDR · Spite 10% thorns
        // and 5% DR · Assassin 20% crit dmg.
        const totals = passiveTotals(
            mage(["Stoneskin", "IronWill", "ArcaneFlow", "Spite", "Assassin"])
        );
        expect(totals).toEqual([
            { stat: "cooldown_reduction", value: 6 },
            { stat: "damage_reduction", value: 5 },
            { stat: "cc_reduction", value: 20 },
            { stat: "crit_damage", value: 20 },
            { stat: "thorns", value: 10 },
        ]);
    });

    it("excludes inactive passives", () => {
        // Kindling (fire epic) and Explosive (Fireball legendary) are inactive for an
        // Occultist who lost fire; only Keen Eye's crit damage counts.
        const occultist: Partial<PassiveResolverInput> = {
            character: "Occultist" as PlayerName,
            ascension: { class: ascendedClassFor("Occultist", "Ranger"), second: "Ranger" },
        };
        const input = mage(["KeenEye", "Kindling", "Explosive"], occultist);
        expect(resolvePassives(input).inactive).toEqual(["Kindling", "Explosive"]);
        expect(passiveTotals(input)).toEqual([{ stat: "crit_damage", value: 10 }]);
    });

    it("orders every passive-only stat exactly once", () => {
        const mods = resolvePassives(
            mage(["Patience", "Sanctity", "AegisLore", "DeepReserves", "Thrift"])
        ).mods;
        expect(passiveTotalsFrom(mods).map(({ stat }) => stat)).toEqual([
            "effect_duration",
            "healing_done",
            "shield_strength",
            "resource_regen",
            "resource_max",
            "cost_reduction",
        ]);
        expect(new Set(PASSIVE_TOTAL_ORDER).size).toBe(PASSIVE_TOTAL_ORDER.length);
        expect(PASSIVE_TOTAL_ORDER).toHaveLength(12);
    });
});

// Passives S1 (#902): the existing-stat passives, each through the stat seam.
// Catalogue amounts are % of the total stat (crit chance in points); the
// interval stat attack_speed shrinks by the % (lower is faster). Mending and
// Lifeblood's "HP regen" is health_regen_value (heal per tick), up by the %.
describe("existing-stat passives (S1)", () => {
    const sheet: PlayerStats = {
        attack_power: 100,
        magic_power: 100,
        critical_chance: 10,
        speed: 100,
        defence: 100,
        health_max: 1000,
        attack_speed: 1,
        health_regen_rate: 1,
        health_regen_value: 10,
        resource_type: "mana",
    };

    const cases: [PassiveType, PassiveDefTier, Partial<PlayerStats>][] = [
        ["Brawn", "common", { attack_power: 105 }],
        ["Insight", "common", { magic_power: 105 }],
        ["Vigor", "common", { health_max: 1060 }],
        ["Bulwark", "common", { defence: 106 }],
        ["Swiftness", "common", { speed: 104 }],
        ["Precision", "common", { critical_chance: 12 }],
        ["Celerity", "common", { attack_speed: 0.96 }],
        ["Mending", "common", { health_regen_value: 11 }],
        ["WarriorsGrit", "fine", { attack_power: 108, health_max: 1030 }],
        ["Fleetfoot", "fine", { speed: 106, attack_speed: 0.97 }],
        ["Lifeblood", "fine", { health_max: 1080, health_regen_value: 11.5 }],
        ["BattleTrance", "rare", { attack_power: 110, attack_speed: 0.94 }],
    ];

    it.each(cases)("%s (%s) changes only its stats, by the catalogue amount", (id, tier, want) => {
        const input = mage([id]);
        expect(PASSIVE_DEFS[id].tier).toBe(tier);
        expect(resolvePassives(input).mods).toEqual({});
        const next = withPassiveStats(sheet, input);
        for (const [key, value] of Object.entries(sheet)) {
            const expected = want[key as keyof PlayerStats] ?? value;
            if (typeof expected === "number")
                expect(next[key as keyof PlayerStats]).toBeCloseTo(expected);
            else expect(next[key as keyof PlayerStats]).toBe(expected);
        }
    });

    it("works for every class and ascension (universal, never inactive)", () => {
        const ids = cases.map(([id]) => id);
        for (const character of ["Cleric", "Mage", "Occultist", "Ranger", "Warrior"]) {
            const input = mage(ids.slice(0, 5), { character: character as PlayerName });
            expect(resolvePassives(input).inactive).toEqual([]);
        }
    });

    it("stacks additively: Brawn + Warrior's Grit is +13% AP, +3% HP", () => {
        const next = withPassiveStats(sheet, mage(["Brawn", "WarriorsGrit"]));
        expect(next.attack_power).toBeCloseTo(113);
        expect(next.health_max).toBeCloseTo(1030);
    });

    it("stacks the interval stat additively too: Celerity + Battle Trance is 10% faster", () => {
        expect(
            withPassiveStats(sheet, mage(["Celerity", "BattleTrance"])).attack_speed
        ).toBeCloseTo(0.9);
    });

    it("shrinks health_regen_rate (an interval) by the percent", () => {
        expect(applyPassiveStats(sheet, { health_regen_rate: 10 }).health_regen_rate).toBeCloseTo(
            0.9
        );
    });
});
