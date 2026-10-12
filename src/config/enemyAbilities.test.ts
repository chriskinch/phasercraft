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
const deathBlast: AbilityDef = {
    kind: "deathBlast",
    radius: 80,
    damage: 2,
    bane: { kind: "poison" },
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

    it("accepts a valid deathBlast, with or without fuse and bane", () => {
        expect(validateAbility(deathBlast)).toEqual([]);
        expect(validateAbility({ kind: "deathBlast", radius: 50, damage: 1, fuse_ms: 0 })).toEqual(
            []
        );
    });

    it.each([
        ["not an object", null],
        ["unknown kind", { kind: "teleport" }],
        ["missing kind", { threshold: 0.5 }],
        ["threshold of 0", { kind: "enrage", threshold: 0, speed: 1.5 }],
        ["threshold of 1", { kind: "enrage", threshold: 1, speed: 1.5 }],
        ["non-numeric speed", { kind: "enrage", threshold: 0.5, speed: "fast" }],
        ["zero speed", { kind: "enrage", threshold: 0.5, speed: 0 }],
        ["zero deathBlast radius", { kind: "deathBlast", radius: 0, damage: 1 }],
        ["negative deathBlast damage", { kind: "deathBlast", radius: 50, damage: -1 }],
        ["negative fuse_ms", { kind: "deathBlast", radius: 50, damage: 1, fuse_ms: -1 }],
        ["unknown bane", { kind: "deathBlast", radius: 50, damage: 1, bane: { kind: "doom" } }],
        ["non-object bane", { kind: "deathBlast", radius: 50, damage: 1, bane: "poison" }],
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

    it("scales deathBlast radius ×1.5 only, as a copy", () => {
        const scaled = scaleAbilityForMiniboss(deathBlast);

        expect(scaled).toEqual({ ...deathBlast, radius: 120 });
        expect(deathBlast).toMatchObject({ radius: 80 });
    });

    it("dispatches each def to its kind's scaler", () => {
        const scalers = {
            enrage: vi.fn((def) => ({ ...def, speed: def.speed * 2 })),
            deathBlast: vi.fn((def) => ({ ...def })),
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
