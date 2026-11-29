import { beforeEach, describe, expect, it, vi } from "vitest";
import Smite from "./Smite";
import type Enemy from "@entities/Enemy/Enemy";
import { ABILITY_SLOTS } from "@/types/game";
import type { PassiveType, SpellOptions, SpellType } from "@/types/game";
import type { PlayerName } from "@entities/Player/AssignClass";
import { resolvePassives, type PassiveResolverInput } from "@/lib/passives";
import { AUGMENT_PARAMS } from "@/lib/augments";
import type { AugmentId } from "@/types/augments";
import Player from "@entities/Player/Player";
import { hittable } from "@entities/Enemy/hittable.testutil";

// Judgement (#950): with the legendary active, Radiant Strike's heal is
// doubled and its overheal tops up the shield. The augments
// come from the real resolver, so the loadout gating is real.

let augments: AugmentId[] = [];
const DAMAGE = 100;
const HEAL = 40;
const setValue = vi.fn((value: object) => ({
    amount: value === smiteValues.damage ? DAMAGE : HEAL,
    crit: false,
}));
const smiteValues = vi.hoisted(() => ({ damage: {}, healing: {} }));

vi.mock("@entities/Weapons/Projectile", () => ({ default: vi.fn() }));
vi.mock("@services/sfx", () => ({ playSfx: vi.fn(() => true) }));
vi.mock("@/lib/spellValues", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/lib/spellValues")>();
    return { ...actual, SPELL_VALUES: { ...actual.SPELL_VALUES, Smite: smiteValues } };
});

vi.mock("./Spell", () => ({
    default: class {
        constructor(config: Record<string, unknown>) {
            Object.assign(this, config);
        }
        setValue(value: object) {
            return setValue(value);
        }
        cleanup() {}
    },
}));

vi.mock("@helpers/playerAugments", () => ({ playerAugments: () => augments }));

const slots = <T>(...ids: (T | null)[]): (T | null)[] => [
    ...ids,
    ...Array<null>(ABILITY_SLOTS - ids.length).fill(null),
];

// A Cleric with `abilities` slotted and `passives` equipped.
const equip = (passives: PassiveType[], abilities: SpellType[] = ["Smite"]) => {
    const input: PassiveResolverInput = {
        character: "Cleric" as PlayerName,
        ascension: null,
        abilityLoadout: slots(...abilities),
        passiveLoadout: slots(...passives),
        learnedPassives: passives,
    };
    augments = resolvePassives(input).augments;
};

const enemyAt = (x: number, y = 0): Enemy =>
    ({ x, y, alive: true, active: true, ...hittable() }) as unknown as Enemy;

const CAP = AUGMENT_PARAMS.judgement.shieldMaxHpPct;
const MULT = AUGMENT_PARAMS.judgement.healMultiplier;

function cast(enemies: Enemy[], target: Enemy, overheal = 0) {
    const graphics = () => {
        const g = { lineStyle: vi.fn(), lineBetween: vi.fn(), destroy: vi.fn() };
        return Object.assign(g, { setDepth: vi.fn(() => g) });
    };
    const scene = {
        enemies: { getChildren: () => enemies },
        add: { graphics: vi.fn(graphics) },
        tweens: { add: vi.fn(() => ({ remove: vi.fn() })) },
    };
    const heal = vi.fn(() => overheal);
    const topUpShield = vi.fn();
    const spell = new Smite({
        scene,
        player: { health: { adjustValue: heal }, topUpShield, shieldValue: () => 0 },
    } as unknown as SpellOptions);
    spell.effect(target);
    return { heal, topUpShield };
}

// A player at 1000 max HP with the real shield seams (topUpShield, shieldValue):
// every heal overflows by `overheal`.
function realShieldCast(overheal: number, shield = 0) {
    const pool = { value: shield };
    const player = {
        health: { stats: { max: 1000 }, adjustValue: vi.fn(() => overheal) },
        shield: {
            getValue: () => pool.value,
            setValue: (v: number) => (pool.value = v),
            hasShield: () => pool.value > 0,
        },
        topUpShield: Player.prototype.topUpShield,
        shieldValue: Player.prototype.shieldValue,
        hasShield: Player.prototype.hasShield,
    };
    const target = enemyAt(0);
    const spell = new Smite({
        scene: { enemies: { getChildren: () => [target] } },
        player,
    } as unknown as SpellOptions);
    spell.effect(target);
    return pool;
}

describe("Smite with Judgement", () => {
    beforeEach(() => vi.clearAllMocks());

    it("doubles the heal and shields the overheal up to the cap", () => {
        equip(["Judgement"]);
        const target = enemyAt(0);
        const { heal, topUpShield } = cast([target], target, 25);

        expect(heal).toHaveBeenCalledWith(HEAL * MULT, "heal", false);
        expect(topUpShield).toHaveBeenCalledExactlyOnceWith(CAP, 25);
        expect(target.hit).toHaveBeenCalledOnce();
    });

    it("makes no shield without overheal", () => {
        equip(["Judgement"]);
        const target = enemyAt(0);
        const { topUpShield } = cast([target], target, 0);
        expect(topUpShield).not.toHaveBeenCalled();
    });

    it.each([
        ["not equipped", [] as PassiveType[], ["Smite"] as SpellType[]],
        ["Smite is not slotted", ["Judgement"] as PassiveType[], ["Heal"] as SpellType[]],
        [
            "only Chain of Light is equipped",
            ["ChainOfLight"] as PassiveType[],
            ["Smite"] as SpellType[],
        ],
    ])("does nothing when %s", (_, passives, abilities) => {
        equip(passives, abilities);
        const target = enemyAt(0);
        const { heal, topUpShield } = cast([target], target, 25);
        expect(heal).toHaveBeenCalledWith(HEAL, "heal", false);
        expect(topUpShield).not.toHaveBeenCalled();
    });

    it("with Chain of Light each jump heals doubled at the chain scale and shields its overheal", () => {
        equip(["ChainOfLight", "Judgement"]);
        const enemies = [enemyAt(0), enemyAt(40), enemyAt(80)];
        const { heal, topUpShield } = cast(enemies, enemies[0]!, 10);
        const scale = AUGMENT_PARAMS.chainOfLight.jumpPct / 100;

        expect(heal.mock.calls.map((c) => (c as unknown[])[0])).toEqual([
            HEAL * MULT,
            HEAL * MULT * scale,
            HEAL * MULT * scale,
        ]);
        expect(topUpShield).toHaveBeenCalledTimes(3);
    });

    it("Radiance + Judgement share one conversion: shield gained never exceeds the overheal", () => {
        equip(["Radiance", "Judgement"]);
        expect(augments).toEqual(expect.arrayContaining(["radiance", "judgement"]));
        // Overheal 50: Radiance shields all 50, so Judgement adds nothing (not 100).
        expect(realShieldCast(50).value).toBe(50);
        // Overheal 200: Radiance fills its 10% cap (100), Judgement converts the
        // other 100 but stops at its own 15% cap (150).
        expect(realShieldCast(200).value).toBe(150);
    });

    it("Radiance alone stays at 10% max HP; Judgement alone caps at 15%", () => {
        equip(["Radiance"]);
        expect(realShieldCast(500).value).toBe(100);
        equip(["Judgement"]);
        expect(realShieldCast(500).value).toBe(150);
    });

    it("a bigger existing shield is kept and nothing is double-counted", () => {
        equip(["Radiance", "Judgement"]);
        expect(realShieldCast(30, 140).value).toBe(150);
        expect(realShieldCast(5, 120).value).toBe(125);
    });
});
