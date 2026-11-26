// @vitest-environment node
import { describe, it, expect } from "vitest";
import { ABILITY_SLOTS, PASSIVE_DEFS } from "@/types/game";
import type { PassiveType, SpellType } from "@/types/game";
import type { PlayerName } from "@entities/Player/AssignClass";
import {
    NO_COMBAT_EXTRAS,
    critDamageMultiplier,
    isPlayerOwned,
    lifestealHeal,
    mitigateIncoming,
    resolveCombatExtras,
    thornsDamage,
} from "./combatExtras";
import type { PassiveResolverInput } from "./passives";

const slots = <T>(...ids: (T | null)[]): (T | null)[] => [
    ...ids,
    ...Array<null>(ABILITY_SLOTS - ids.length).fill(null),
];

const warrior = (...passives: PassiveType[]): PassiveResolverInput => ({
    character: "Warrior" as PlayerName,
    ascension: null,
    abilityLoadout: slots<SpellType>(),
    passiveLoadout: slots(...passives),
    learnedPassives: passives,
});

describe("resolveCombatExtras", () => {
    it("is all zero with no passives, or without a passive loadout", () => {
        expect(resolveCombatExtras(warrior())).toEqual(NO_COMBAT_EXTRAS);
        expect(resolveCombatExtras(undefined)).toEqual(NO_COMBAT_EXTRAS);
        expect(resolveCombatExtras({} as PassiveResolverInput)).toEqual(NO_COMBAT_EXTRAS);
    });

    it.each<[PassiveType, Partial<typeof NO_COMBAT_EXTRAS>]>([
        ["KeenEye", { critDamage: 10 }],
        ["Assassin", { critDamage: 20 }],
        ["VampiricEdge", { lifesteal: 3 }],
        ["Spite", { thorns: 10, damageReduction: 5 }],
    ])("reads %s's combat extras", (id, extras) => {
        expect(resolveCombatExtras(warrior(id))).toEqual({ ...NO_COMBAT_EXTRAS, ...extras });
    });

    it("sums stacked passives with no cap", () => {
        expect(resolveCombatExtras(warrior("KeenEye", "Assassin", "Spite"))).toEqual({
            critDamage: 30,
            lifesteal: 0,
            damageReduction: 5,
            thorns: 10,
        });
    });

    it("re-resolves when the loadout changes, and reuses the result when it doesn't", () => {
        const input = warrior("Assassin");
        const first = resolveCombatExtras(input);
        expect(resolveCombatExtras({ ...input })).toBe(first);
        expect(resolveCombatExtras(warrior("KeenEye")).critDamage).toBe(10);
    });
});

describe("combat-extras registry (S4)", () => {
    it("defines the 4 catalogue passives with their tier and stats", () => {
        expect(PASSIVE_DEFS.KeenEye).toMatchObject({
            tier: "fine",
            stats: { critical_chance: 3, crit_damage: 10 },
        });
        expect(PASSIVE_DEFS.VampiricEdge).toMatchObject({
            tier: "rare",
            stats: { attack_power: 8, lifesteal: 3 },
        });
        expect(PASSIVE_DEFS.Spite).toMatchObject({
            tier: "rare",
            stats: { thorns: 10, damage_reduction: 5 },
        });
        expect(PASSIVE_DEFS.Assassin).toMatchObject({
            tier: "rare",
            stats: { critical_chance: 5, crit_damage: 20 },
        });
    });

    it("every passive with a combat-extras key resolves it through the seam", () => {
        const keys = ["crit_damage", "lifesteal", "damage_reduction", "thorns"] as const;
        const field = {
            crit_damage: "critDamage",
            lifesteal: "lifesteal",
            damage_reduction: "damageReduction",
            thorns: "thorns",
        } as const;
        const users = (Object.keys(PASSIVE_DEFS) as PassiveType[]).filter((id) =>
            keys.some((key) => PASSIVE_DEFS[id].stats[key] !== undefined)
        );
        expect(users).toEqual(
            expect.arrayContaining(["KeenEye", "VampiricEdge", "Spite", "Assassin"])
        );
        for (const id of users.filter(
            (id) => !PASSIVE_DEFS[id].school && !PASSIVE_DEFS[id].ability
        )) {
            const extras = resolveCombatExtras(warrior(id));
            for (const key of keys)
                expect(extras[field[key]]).toBe(PASSIVE_DEFS[id].stats[key] ?? 0);
        }
    });
});

describe("combat-extras helpers", () => {
    it("crit damage multiplies the crit multiplier", () => {
        expect(critDamageMultiplier(0)).toBe(1);
        expect(1.5 * critDamageMultiplier(10)).toBeCloseTo(1.65);
        expect(1.5 * critDamageMultiplier(20)).toBeCloseTo(1.8);
    });

    it("lifesteal heals a share of the damage dealt", () => {
        expect(lifestealHeal(100, 3)).toBe(3);
        expect(lifestealHeal(50, 0)).toBe(0);
        expect(lifestealHeal(0, 3)).toBe(0);
    });

    it("lifesteal and crit damage are the player's own: minion hits are excluded", () => {
        expect(isPlayerOwned({ kind: "weapon" })).toBe(true);
        expect(isPlayerOwned({ kind: "spell", id: "Fireball" })).toBe(true);
        expect(isPlayerOwned({ kind: "dot", id: "burn" })).toBe(true);
        expect(isPlayerOwned({ kind: "thorns" })).toBe(true);
        expect(isPlayerOwned({ kind: "minion" })).toBe(false);
    });

    it("mitigation order: defence first, then damage reduction on what's left", () => {
        // No reduction: the pre-passives formula, unchanged.
        expect(mitigateIncoming(41, 0, 0)).toBe(41);
        expect(mitigateIncoming(100, 25, 0)).toBe(Math.ceil(100 * (100 / 125)));
        // 100 power, 25 defence → 80; then 5% DR of that → 76. DR scales the
        // post-defence damage (it is not added to defence), rounded up once.
        expect(mitigateIncoming(100, 25, 5)).toBe(76);
        expect(mitigateIncoming(33, 10, 5)).toBe(Math.ceil(33 * (100 / 110) * 0.95));
        // No cap: 100%+ reduction takes the hit to 0, never negative.
        expect(mitigateIncoming(100, 0, 100)).toBe(0);
        expect(mitigateIncoming(100, 0, 150)).toBe(0);
    });

    it("thorns reflects a share of the raw power, rounded up", () => {
        expect(thornsDamage(100, 10)).toBe(10);
        expect(thornsDamage(41, 10)).toBe(5);
        expect(thornsDamage(100, 0)).toBe(0);
        expect(thornsDamage(0, 10)).toBe(0);
    });
});
