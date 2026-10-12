import { describe, it, expect, vi } from "vitest";
import enemyTypes from "@config/enemies.json";
import { promoteToMiniboss } from "./area";
import {
    ABILITY_VALIDATORS,
    MINIBOSS_ABILITY_SCALERS,
    MINIBOSS_ABILITY_SCALING,
    scaleAbilitiesForMiniboss,
    scaleAbilityForMiniboss,
    scaleMinibossRadius,
    scaleMinibossSummonCap,
    scaleMinibossSummonCount,
    validateAbility,
    type AbilityScalers,
} from "./enemyAbilities";
import { ABILITY_HANDLERS } from "@entities/Enemy/abilities/registry";
import type { AbilityDef, EnemyType } from "@/types/game";

const enrage: AbilityDef = { kind: "enrage", threshold: 0.5, speed: 1.5 };
const aura: AbilityDef = {
    kind: "aura",
    radius: 80,
    damage: 15,
    intervalMs: 1000,
    bane: { kind: "burn" },
};

describe("enemies.json abilities", () => {
    const species = Object.entries(enemyTypes) as [EnemyType, { abilities?: unknown }][];

    it.each(species)("%s declares only valid abilities", (_id, config) => {
        const abilities = config.abilities ?? [];
        expect(Array.isArray(abilities)).toBe(true);
        (abilities as unknown[]).forEach((def) => expect(validateAbility(def)).toEqual([]));
    });
});

describe("validateAbility", () => {
    it("accepts a valid enrage", () => {
        expect(validateAbility(enrage)).toEqual([]);
    });

    it("accepts a valid aura, with or without a bane", () => {
        expect(validateAbility(aura)).toEqual([]);
        expect(validateAbility({ kind: "aura", radius: 80, damage: 15, intervalMs: 1000 })).toEqual(
            []
        );
        expect(validateAbility({ ...aura, bane: { kind: "slow", durationMs: 2000 } })).toEqual([]);
    });

    it.each([
        ["not an object", null],
        ["aura without radius", { kind: "aura", damage: 15, intervalMs: 1000 }],
        ["aura with zero radius", { ...aura, radius: 0 }],
        ["aura with negative damage", { ...aura, damage: -1 }],
        ["aura with zero interval", { ...aura, intervalMs: 0 }],
        ["aura with an unknown bane", { ...aura, bane: { kind: "freeze" } }],
        ["aura with a non-object bane", { ...aura, bane: "burn" }],
        ["aura with a zero bane duration", { ...aura, bane: { kind: "burn", durationMs: 0 } }],
        ["aura with bane stat overrides", { ...aura, bane: { kind: "slow", stats: {} } }],
        ["unknown kind", { kind: "teleport" }],
        ["missing kind", { threshold: 0.5 }],
        ["threshold of 0", { kind: "enrage", threshold: 0, speed: 1.5 }],
        ["threshold of 1", { kind: "enrage", threshold: 1, speed: 1.5 }],
        ["non-numeric speed", { kind: "enrage", threshold: 0.5, speed: "fast" }],
        ["zero speed", { kind: "enrage", threshold: 0.5, speed: 0 }],
    ])("rejects %s", (_label, def) => {
        expect(validateAbility(def).length).toBeGreaterThan(0);
    });

    it("has a validator, handler and miniboss scaler for every kind", () => {
        const kinds = Object.keys(ABILITY_VALIDATORS).sort();
        expect(Object.keys(ABILITY_HANDLERS).sort()).toEqual(kinds);
        expect(Object.keys(MINIBOSS_ABILITY_SCALERS).sort()).toEqual(kinds);
    });
});

describe("miniboss ability scaling", () => {
    it("holds the agreed factors (2026-10-10)", () => {
        expect(MINIBOSS_ABILITY_SCALING).toEqual({
            radius: 1.5,
            summon_count_bonus: 1,
            summon_cap: 2,
        });
        expect(scaleMinibossRadius(100)).toBe(150);
        expect(scaleMinibossSummonCount(2)).toBe(3);
        expect(scaleMinibossSummonCap(4)).toBe(8);
    });

    it("leaves enrage unscaled, as a copy", () => {
        const scaled = scaleAbilityForMiniboss(enrage);

        expect(scaled).toEqual(enrage);
        expect(scaled).not.toBe(enrage);
    });

    it("scales aura radius ×1.5, as a copy, leaving the rest", () => {
        const scaled = scaleAbilityForMiniboss(aura);

        expect(scaled).toEqual({ ...aura, radius: 120 });
        expect(scaled).not.toBe(aura);
        expect(aura).toMatchObject({ radius: 80 });
    });

    it("dispatches each def to its kind's scaler", () => {
        const scalers = {
            enrage: vi.fn((def) => ({ ...def, speed: def.speed * 2 })),
            aura: vi.fn((def) => ({ ...def })),
        } satisfies AbilityScalers;

        const scaled = scaleAbilitiesForMiniboss([enrage], scalers);

        expect(scalers.enrage).toHaveBeenCalledWith(enrage);
        expect(scaled).toEqual([{ ...enrage, speed: 3 }]);
        expect(enrage.speed).toBe(1.5);
    });

    it("promotes a species without abilities to a miniboss without abilities", () => {
        (Object.keys(enemyTypes) as EnemyType[])
            .filter((id) => !("abilities" in enemyTypes[id]))
            .forEach((id) => expect(promoteToMiniboss(id).abilities).toBeUndefined());
    });
});
