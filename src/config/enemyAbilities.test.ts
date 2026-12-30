import { describe, it, expect, vi } from "vitest";
import enemyTypes from "@config/enemies";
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
const haste: AbilityDef = { kind: "haste", radius: 100, speed: 1.3, attack_speed: 1.2 };
const shieldAllies: AbilityDef = { kind: "shieldAllies", radius: 120, interval: 5, amount: 0.2 };
const flee: AbilityDef = { kind: "flee", distance: 150 };
const support = [haste, shieldAllies, flee];
// Fixture defs: no shipped species uses summon/split yet (#628).
const summon = { kind: "summon", species: "baby-ghoul", count: 2, interval: 5, cap: 4 };
const split = { kind: "split", species: "baby-ghoul", count: 2, scale: 0.5, hp: 0.3 };
const deathBlast: AbilityDef = {
    kind: "deathBlast",
    radius: 80,
    damage: 2,
    bane: { kind: "poison" },
};
const aura: AbilityDef = {
    kind: "aura",
    radius: 80,
    damage: 15,
    intervalMs: 1000,
    bane: { kind: "burn" },
};
const onHit: AbilityDef = {
    kind: "onHit",
    bane: "slow",
    chance: 0.5,
    durationMs: 2000,
    magnitude: 0.3,
};

describe("config/enemies/ abilities", () => {
    const species = Object.entries(enemyTypes) as [EnemyType, { abilities?: unknown }][];

    it.each(species)("%s declares only valid abilities", (_id, config) => {
        const abilities = config.abilities ?? [];
        expect(Array.isArray(abilities)).toBe(true);
        (abilities as unknown[]).forEach((def) => expect(validateAbility(def)).toEqual([]));
    });
});

describe("validateAbility", () => {
    it("accepts a valid enrage, summon and split", () => {
        expect(validateAbility(enrage)).toEqual([]);
        expect(validateAbility(summon)).toEqual([]);
        expect(validateAbility({ ...summon, initial_delay: 2 })).toEqual([]);
        expect(validateAbility({ ...summon, initial_delay: summon.interval })).toEqual([]);
        expect(validateAbility(split)).toEqual([]);
    });

    it("accepts a valid deathBlast, with or without fuse and bane", () => {
        expect(validateAbility(deathBlast)).toEqual([]);
        expect(validateAbility({ kind: "deathBlast", radius: 50, damage: 1, fuse_ms: 0 })).toEqual(
            []
        );
    });

    it("accepts a valid aura, with or without a bane", () => {
        expect(validateAbility(aura)).toEqual([]);
        expect(validateAbility({ kind: "aura", radius: 80, damage: 15, intervalMs: 1000 })).toEqual(
            []
        );
        expect(validateAbility({ ...aura, bane: { kind: "slow", durationMs: 2000 } })).toEqual([]);
    });

    it("accepts a valid onHit, with or without overrides", () => {
        expect(validateAbility(onHit)).toEqual([]);
        expect(validateAbility({ kind: "onHit", bane: "weaken", chance: 1 })).toEqual([]);
        expect(validateAbility({ kind: "onHit", bane: "weaken", chance: 1, every: 5 })).toEqual([]);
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
        ["haste without radius", { kind: "haste", speed: 1.5, attack_speed: 1.5 }],
        ["haste slowing", { kind: "haste", radius: 100, speed: 0.5, attack_speed: 1.5 }],
        [
            "shieldAllies zero interval",
            { kind: "shieldAllies", radius: 100, interval: 0, amount: 0.3 },
        ],
        ["shieldAllies amount > 1", { kind: "shieldAllies", radius: 100, interval: 4, amount: 2 }],
        ["flee without distance", { kind: "flee" }],
        ["summon of an unknown species", { ...summon, species: "dragon" }],
        ["summon count of 0", { ...summon, count: 0 }],
        ["fractional summon count", { ...summon, count: 1.5 }],
        ["zero summon interval", { ...summon, interval: 0 }],
        ["zero summon initial delay", { ...summon, initial_delay: 0 }],
        ["negative summon initial delay", { ...summon, initial_delay: -1 }],
        ["non-numeric summon initial delay", { ...summon, initial_delay: "fast" }],
        ["non-finite summon initial delay", { ...summon, initial_delay: Infinity }],
        ["summon initial delay beyond interval", { ...summon, initial_delay: 6 }],
        ["missing summon cap", { ...summon, cap: undefined }],
        ["split of an unknown species", { ...split, species: "dragon" }],
        ["split count of 0", { ...split, count: 0 }],
        ["zero split scale", { ...split, scale: 0 }],
        ["split hp above 1", { ...split, hp: 1.5 }],
        ["split hp of 0", { ...split, hp: 0 }],
        ["zero deathBlast radius", { kind: "deathBlast", radius: 0, damage: 1 }],
        ["negative deathBlast damage", { kind: "deathBlast", radius: 50, damage: -1 }],
        ["negative fuse_ms", { kind: "deathBlast", radius: 50, damage: 1, fuse_ms: -1 }],
        ["unknown bane", { kind: "deathBlast", radius: 50, damage: 1, bane: { kind: "doom" } }],
        ["non-object bane", { kind: "deathBlast", radius: 50, damage: 1, bane: "poison" }],
        ["onHit unknown bane", { kind: "onHit", bane: "curse", chance: 1 }],
        ["onHit missing bane", { kind: "onHit", chance: 1 }],
        ["onHit chance of 0", { kind: "onHit", bane: "poison", chance: 0 }],
        ["onHit chance above 1", { kind: "onHit", bane: "poison", chance: 1.5 }],
        ["onHit missing chance", { kind: "onHit", bane: "poison" }],
        ["onHit every of 0", { kind: "onHit", bane: "weaken", chance: 1, every: 0 }],
        ["onHit fractional every", { kind: "onHit", bane: "weaken", chance: 1, every: 2.5 }],
        ["onHit zero duration", { kind: "onHit", bane: "poison", chance: 1, durationMs: 0 }],
        ["onHit negative magnitude", { kind: "onHit", bane: "slow", chance: 1, magnitude: -1 }],
        [
            "onHit stat bane magnitude > 1",
            { kind: "onHit", bane: "slow", chance: 1, magnitude: 1.5 },
        ],
    ])("rejects %s", (_label, def) => {
        expect(validateAbility(def).length).toBeGreaterThan(0);
    });

    it.each(support)("accepts a valid $kind", (def) => {
        expect(validateAbility(def)).toEqual([]);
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

    it("scales haste and shieldAllies radius ×1.5, leaves flee unscaled", () => {
        expect(scaleAbilitiesForMiniboss(support)).toEqual([
            { ...haste, radius: 150 },
            { ...shieldAllies, radius: 180 },
            flee,
        ]);
        expect(scaleAbilityForMiniboss(flee)).not.toBe(flee);
    });

    it("scales deathBlast radius ×1.5 only, as a copy", () => {
        const scaled = scaleAbilityForMiniboss(deathBlast);

        expect(scaled).toEqual({ ...deathBlast, radius: 120 });
        expect(deathBlast).toMatchObject({ radius: 80 });
    });

    it("scales aura radius ×1.5, as a copy, leaving the rest", () => {
        const scaled = scaleAbilityForMiniboss(aura);

        expect(scaled).toEqual({ ...aura, radius: 120 });
        expect(scaled).not.toBe(aura);
        expect(aura).toMatchObject({ radius: 80 });
    });

    it("leaves onHit unscaled, as a copy", () => {
        const scaled = scaleAbilityForMiniboss(onHit);

        expect(scaled).toEqual(onHit);
        expect(scaled).not.toBe(onHit);
    });

    it("dispatches each def to its kind's scaler", () => {
        const scalers = {
            ...MINIBOSS_ABILITY_SCALERS,
            enrage: vi.fn((def) => ({ ...def, speed: def.speed * 2 })),
            summon: vi.fn((def) => def),
            split: vi.fn((def) => def),
            deathBlast: vi.fn((def) => ({ ...def })),
            aura: vi.fn((def) => ({ ...def })),
            onHit: vi.fn((def) => ({ ...def })),
        } satisfies AbilityScalers;

        const scaled = scaleAbilitiesForMiniboss([enrage], scalers);

        expect(scalers.enrage).toHaveBeenCalledWith(enrage);
        expect(scaled).toEqual([{ ...enrage, speed: 3 }]);
        expect(enrage.speed).toBe(1.5);
    });

    it("summon: count +1 and cap ×2 for a miniboss, as a copy", () => {
        const def: AbilityDef = {
            kind: "summon",
            species: "baby-ghoul",
            count: 2,
            interval: 5,
            cap: 4,
        };

        const scaled = scaleAbilityForMiniboss(def);

        expect(scaled).toEqual({ ...def, count: 3, cap: 8 });
        expect(def).toEqual({
            kind: "summon",
            species: "baby-ghoul",
            count: 2,
            interval: 5,
            cap: 4,
        });
    });

    it("leaves split unscaled, as a copy", () => {
        const def: AbilityDef = {
            kind: "split",
            species: "baby-ghoul",
            count: 2,
            scale: 0.5,
            hp: 0.3,
        };

        const scaled = scaleAbilityForMiniboss(def);

        expect(scaled).toEqual(def);
        expect(scaled).not.toBe(def);
    });

    it("promotes a species without abilities to a miniboss without abilities", () => {
        (Object.keys(enemyTypes) as EnemyType[])
            .filter((id) => !("abilities" in enemyTypes[id]))
            .forEach((id) => expect(promoteToMiniboss(id).abilities).toBeUndefined());
    });
});

describe("validateAbility: signature (#1170)", () => {
    const charge = {
        kind: "signature",
        name: "Charge",
        shape: "line",
        size: 200,
        windup: 0.8,
        damage: 2.5,
        effect: { kind: "stun", seconds: 0.5 },
        cooldown: [6, 10],
        charge: true,
    };

    it("accepts the boar's Charge", () => {
        expect(validateAbility(charge)).toEqual([]);
    });

    it("accepts a bane effect", () => {
        expect(validateAbility({ ...charge, charge: undefined, effect: { kind: "burn" } })).toEqual(
            []
        );
    });

    it("rejects bad shapes, cooldowns, effects and a charge off a line", () => {
        expect(validateAbility({ ...charge, shape: "square" })).not.toEqual([]);
        expect(validateAbility({ ...charge, cooldown: [10, 6] })).not.toEqual([]);
        expect(validateAbility({ ...charge, effect: { kind: "stun" } })).not.toEqual([]);
        expect(validateAbility({ ...charge, effect: { kind: "dance", seconds: 1 } })).not.toEqual(
            []
        );
        expect(validateAbility({ ...charge, shape: "cone" })).not.toEqual([]);
        expect(validateAbility({ ...charge, blink: true })).not.toEqual([]);
    });
});
