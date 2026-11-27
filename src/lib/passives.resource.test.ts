// @vitest-environment node
import { describe, it, expect } from "vitest";
import { ABILITY_SLOTS, PASSIVE_DEFS } from "@/types/game";
import type { PassiveType, PlayerStats, SpellType } from "@/types/game";
import type { PlayerName } from "@entities/Player/AssignClass";
import {
    applyPassiveMods,
    resolvePassives,
    withPassiveStats,
    type PassiveResolverInput,
} from "./passives";
import { spellCooldownFor, spellCostFor } from "./spellCost";

// Passives S3 (#904, docs/specs/passives.md → Catalogue, Data model): the
// resource + cooldown seam. `resource_max` / `resource_regen` raise the pool's
// max and regen value as % of the total; `cost_reduction` /
// `cooldown_reduction` are read by the spell cost and effective cooldown.

const slots = <T>(...ids: (T | null)[]): (T | null)[] => [
    ...ids,
    ...Array<null>(ABILITY_SLOTS - ids.length).fill(null),
];

const mage = (passives: PassiveType[]): PassiveResolverInput => ({
    character: "Mage" as PlayerName,
    ascension: null,
    abilityLoadout: slots<SpellType>("Fireball"),
    passiveLoadout: slots(...passives),
    learnedPassives: passives,
});

const pool: PlayerStats = {
    magic_power: 100,
    resource_max: 500,
    resource_regen_value: 2,
    resource_regen_rate: 0.2,
};

const fireball = { cost: { rage: 20, mana: 50, energy: 30 }, cooldown: 30, energyCooldown: 10 };

describe("S3 catalogue passives", () => {
    it.each([
        ["Wellspring", "common", { resource_regen: 6 }],
        ["ScholarsFocus", "fine", { magic_power: 8, resource_regen: 4 }],
        ["Thrift", "fine", { cost_reduction: 5, resource_max: 3 }],
        ["ArcaneFlow", "rare", { magic_power: 10, cooldown_reduction: 6 }],
        ["DeepReserves", "rare", { resource_max: 10, resource_regen: 10 }],
    ] as const)("%s is a %s passive with its catalogue stats", (id, tier, stats) => {
        const def = PASSIVE_DEFS[id];
        expect(def.tier).toBe(tier);
        expect(def.stats).toEqual(stats);
        expect(def.name).toBeTruthy();
        expect(def.effect).toBeTruthy();
    });

    // Equipping each one changes the outcome it promises.
    it("Wellspring raises resource regen by 6%", () => {
        expect(withPassiveStats(pool, mage([])).resource_regen_value).toBe(2);
        expect(withPassiveStats(pool, mage(["Wellspring"])).resource_regen_value).toBeCloseTo(2.12);
    });

    it("Scholar's Focus raises magic power 8% and resource regen 4%", () => {
        const stats = withPassiveStats(pool, mage(["ScholarsFocus"]));
        expect(stats.magic_power).toBeCloseTo(108);
        expect(stats.resource_regen_value).toBeCloseTo(2.08);
    });

    it("Thrift cuts resource costs 5% and raises max resource 3%", () => {
        const input = mage(["Thrift"]);
        expect(withPassiveStats(pool, input).resource_max).toBeCloseTo(515);
        const { mods } = resolvePassives(input);
        expect(spellCostFor(fireball, "mana")).toBe(50);
        expect(spellCostFor(fireball, "mana", mods)).toBe(47); // 47.5
        expect(spellCostFor(fireball, "rage", mods)).toBe(19);
    });

    it("Arcane Flow raises magic power 10% and cuts cooldowns 6%", () => {
        const input = mage(["ArcaneFlow"]);
        expect(withPassiveStats(pool, input).magic_power).toBeCloseTo(110);
        const { mods } = resolvePassives(input);
        expect(spellCooldownFor(fireball, "mana", mods)).toBeCloseTo(28.2);
        expect(spellCooldownFor(fireball, "energy", mods)).toBeCloseTo(9.4);
    });

    it("Deep Reserves raises max resource and resource regen 10%", () => {
        const stats = withPassiveStats(pool, mage(["DeepReserves"]));
        expect(stats.resource_max).toBeCloseTo(550);
        expect(stats.resource_regen_value).toBeCloseTo(2.2);
    });

    it("stacks additively across passives, with no caps", () => {
        const input = mage(["Wellspring", "ScholarsFocus", "Thrift", "DeepReserves", "ArcaneFlow"]);
        expect(resolvePassives(input).mods).toEqual({
            resource_regen: 20,
            resource_max: 13,
            cost_reduction: 5,
            cooldown_reduction: 6,
        });
        const stats = withPassiveStats(pool, input);
        expect(stats.resource_regen_value).toBeCloseTo(2.4);
        expect(stats.resource_max).toBeCloseTo(565);
    });
});

describe("applyPassiveMods", () => {
    it("scales the resource max and regen value only", () => {
        const next = applyPassiveMods(pool, { resource_max: 10, resource_regen: 50 });
        expect(next).toEqual({ ...pool, resource_max: 550, resource_regen_value: 3 });
        expect(pool.resource_max).toBe(500); // pure
    });

    it("leaves health and the regen interval alone", () => {
        const stats = { ...pool, health_max: 800, health_regen_value: 10 };
        const next = applyPassiveMods(stats, { resource_max: 10, resource_regen: 10 });
        expect(next.health_max).toBe(800);
        expect(next.health_regen_value).toBe(10);
        expect(next.resource_regen_rate).toBe(0.2);
    });

    it("returns the stats unchanged with nothing to apply or no pool yet", () => {
        expect(applyPassiveMods(pool, {})).toBe(pool);
        expect(applyPassiveMods(pool, { cost_reduction: 5, cooldown_reduction: 6 })).toBe(pool);
        const unseeded = { magic_power: 100 };
        expect(applyPassiveMods(unseeded, { resource_max: 10 })).toBe(unseeded);
    });
});
