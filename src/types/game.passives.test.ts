// @vitest-environment node
import { describe, it, expect } from "vitest";
import {
    COMPONENT_DEFS,
    PASSIVE_DEFS,
    PASSIVE_DISPEL_RETURN,
    PASSIVE_DROP_WEIGHT,
    PASSIVE_SELL_VALUE,
    passiveIcon,
    PASSIVE_TIERS,
    PASSIVE_TYPES,
    SPELL_DEFS,
    STAT_NAMES,
    isPassiveType,
} from "./game";
import type { PassiveStat, PassiveTier, PassiveType } from "./game";

// The approved catalogue (docs/specs/passives.md → Catalogue), section by section.
const CATALOGUE: Record<PassiveTier, readonly string[]> = {
    common: [
        "Brawn",
        "Insight",
        "Vigor",
        "Bulwark",
        "Swiftness",
        "Precision",
        "Celerity",
        "Mending",
        "Wellspring",
    ],
    fine: [
        "WarriorsGrit",
        "ScholarsFocus",
        "Stoneskin",
        "Fleetfoot",
        "KeenEye",
        "Lifeblood",
        "LingeringArts",
        "Thrift",
    ],
    rare: [
        "BattleTrance",
        "ArcaneFlow",
        "IronWill",
        "VampiricEdge",
        "AegisLore",
        "Sanctity",
        "Patience",
        "Spite",
        "DeepReserves",
        "Assassin",
    ],
    epic: [
        "Resonance",
        "Leyline",
        "Kindling",
        "InnerBlaze",
        "Radiance",
        "Devotion",
        "DeepChill",
        "Brittle",
        "Rootbound",
        "Stonehide",
        "Hunger",
        "GravePact",
    ],
    legendary: [
        "Truestrike",
        "HuntersPatience",
        "Aftershock",
        "FaultLine",
        "Unstoppable",
        "Momentum",
        "TunnelVision",
        "Afterimage",
        "Surge",
        "Echo",
        "Shatterguard",
        "LayeredWard",
        "SplitArrows",
        "Ricochet",
        "Cyclone",
        "Lacerate",
        "HallowedTrail",
        "SanctifiedGround",
        "Bloodlust",
        "Berserk",
        "Explosive",
        "TwinFlame",
        "Overcharge",
        "SharedPower",
        "BurningRetort",
        "Vengeance",
        "Steadfast",
        "Zeal",
        "SwiftPrayer",
        "Overflow",
        "ChainOfLight",
        "Judgement",
        "GlacialSpike",
        "FrozenSolid",
        "Bedrock",
        "QuakeShell",
        "Caltrops",
        "BarbedNet",
        "PackLeader",
        "PrimalBond",
        "CrimsonEngine",
        "Reclaim",
        "Contagion",
        "Withering",
        "Legion",
        "GraveBurst",
        "SoulTether",
        "Glutton",
    ],
};

const BASE_SCHOOLS = ["arcane", "fire", "light", "frost", "earth", "dark"];

const PASSIVE_STATS: readonly PassiveStat[] = [
    ...Object.values(STAT_NAMES),
    "effect_duration",
    "healing_done",
    "shield_strength",
    "resource_regen",
    "resource_max",
    "cost_reduction",
    "cooldown_reduction",
    "crit_damage",
    "lifesteal",
    "damage_reduction",
    "thorns",
    "cc_reduction",
];

// PascalCase id → camelCase augment id.
const camel = (id: string) => id.charAt(0).toLowerCase() + id.slice(1);

describe("PASSIVE_DEFS registry", () => {
    it("holds exactly the catalogue: 27 stat, 12 epic, 48 legendary", () => {
        const catalogue = Object.values(CATALOGUE).flat();
        expect([...PASSIVE_TYPES].sort()).toEqual([...catalogue].sort());
        expect(new Set(catalogue).size).toBe(catalogue.length);
        expect(CATALOGUE.common.length + CATALOGUE.fine.length + CATALOGUE.rare.length).toBe(27);
        expect(CATALOGUE.epic).toHaveLength(12);
        expect(CATALOGUE.legendary).toHaveLength(48);
    });

    it.each(PASSIVE_TIERS.flatMap((tier) => CATALOGUE[tier].map((id) => [id, tier] as const)))(
        "%s is defined with tier %s",
        (id, tier) => {
            expect(isPassiveType(id)).toBe(true);
            expect(PASSIVE_DEFS[id as PassiveType].tier).toBe(tier);
        }
    );

    it.each(PASSIVE_TYPES)("%s has a name, copy and at least one valid stat", (id) => {
        const def = PASSIVE_DEFS[id];
        expect(def.name.trim()).not.toBe("");
        expect(def.description.trim()).not.toBe("");
        const stats = Object.entries(def.stats);
        expect(stats.length).toBeGreaterThan(0);
        for (const [stat, value] of stats) {
            expect(PASSIVE_STATS).toContain(stat);
            expect(value).toBeGreaterThan(0);
        }
    });

    it.each(PASSIVE_TYPES)("%s carries the fields its tier needs", (id) => {
        const def = PASSIVE_DEFS[id];
        if (def.tier === "epic") {
            expect(BASE_SCHOOLS).toContain(def.school);
            expect(def.ability).toBeUndefined();
        } else if (def.tier === "legendary") {
            expect(SPELL_DEFS[def.ability]).toBeDefined();
            expect(BASE_SCHOOLS).toContain(SPELL_DEFS[def.ability].school);
            expect(def.school).toBeUndefined();
        } else {
            expect(def.school).toBeUndefined();
            expect(def.ability).toBeUndefined();
            expect(def.augment).toBeUndefined();
            // A stat passive's card text states its stat values.
            for (const value of Object.values(def.stats)) expect(def.effect).toContain(`${value}`);
            return;
        }
        expect(def.augment).toBe(camel(id));
    });

    it.each(PASSIVE_TYPES)("%s is complete: card text, icon and tier values", (id) => {
        const def = PASSIVE_DEFS[id];
        expect(def.effect.trim()).not.toBe("");
        expect(passiveIcon(id)).toBeDefined();
        expect(PASSIVE_DROP_WEIGHT[def.tier]).toBeGreaterThan(0);
        expect(PASSIVE_SELL_VALUE[def.tier]).toBeGreaterThan(0);
        const dispel = PASSIVE_DISPEL_RETURN[def.tier];
        expect(Object.keys(dispel.materials).length).toBeGreaterThan(0);
        for (const [type, count] of Object.entries(dispel.materials)) {
            expect(COMPONENT_DEFS[type as keyof typeof COMPONENT_DEFS]).toBeDefined();
            expect(count).toBeGreaterThan(0);
        }
    });

    it("derives icons: first stat, school, or the named ability", () => {
        expect(passiveIcon("Brawn")).toEqual({ kind: "stat", stat: "attack_power" });
        expect(passiveIcon("Thrift")).toEqual({ kind: "stat", stat: "cost_reduction" });
        expect(passiveIcon("Kindling")).toEqual({ kind: "school", school: "fire" });
        expect(passiveIcon("Explosive")).toEqual({ kind: "ability", spell: "Fireball" });
    });

    it("weights drops towards common and returns more on dispel per tier", () => {
        expect(PASSIVE_TIERS.map((tier) => PASSIVE_DROP_WEIGHT[tier])).toEqual([50, 28, 15, 6, 1]);
        expect(PASSIVE_TIERS.map((tier) => PASSIVE_DISPEL_RETURN[tier].specials)).toEqual([
            0, 0, 0, 1, 3,
        ]);
    });

    it("has 2 epics per base school and 2 legendaries per ability", () => {
        const epics = PASSIVE_TYPES.map((id) => PASSIVE_DEFS[id]).filter((d) => d.tier === "epic");
        for (const school of BASE_SCHOOLS) {
            expect(epics.filter((d) => d.school === school)).toHaveLength(2);
        }
        const perAbility = new Map<string, number>();
        for (const id of PASSIVE_TYPES) {
            const def = PASSIVE_DEFS[id];
            if (def.tier === "legendary") {
                perAbility.set(def.ability, (perAbility.get(def.ability) ?? 0) + 1);
            }
        }
        expect(perAbility.size).toBe(24);
        expect([...perAbility.values()].every((n) => n === 2)).toBe(true);
    });

    it("has unique names and augment ids", () => {
        const names = PASSIVE_TYPES.map((id) => PASSIVE_DEFS[id].name);
        expect(new Set(names).size).toBe(names.length);
        const augments = PASSIVE_TYPES.flatMap((id) => PASSIVE_DEFS[id].augment ?? []);
        expect(new Set(augments).size).toBe(augments.length);
    });

    it("prices every tier, rising with tier", () => {
        const values = PASSIVE_TIERS.map((tier) => PASSIVE_SELL_VALUE[tier]);
        expect(values).toEqual([10, 20, 40, 80, 200]);
    });

    it("defines the CC-reduction passives (S5): Stoneskin (fine), Iron Will (rare)", () => {
        expect(PASSIVE_DEFS.Stoneskin).toMatchObject({
            tier: "fine",
            stats: { defence: 8, cc_reduction: 5 },
        });
        expect(PASSIVE_DEFS.IronWill).toMatchObject({
            tier: "rare",
            stats: { defence: 10, cc_reduction: 15 },
        });
    });

    it("rejects unknown ids", () => {
        expect(isPassiveType("Ghost")).toBe(false);
        expect(isPassiveType("toString")).toBe(false);
        expect(isPassiveType(3)).toBe(false);
    });
});
