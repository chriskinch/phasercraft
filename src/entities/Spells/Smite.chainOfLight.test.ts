import { beforeEach, describe, expect, it, vi } from "vitest";
import Smite from "./Smite";
import type Enemy from "@entities/Enemy/Enemy";
import { ABILITY_SLOTS } from "@/types/game";
import type { PassiveType, SpellOptions, SpellType } from "@/types/game";
import type { PlayerName } from "@entities/Player/AssignClass";
import { resolvePassives, type PassiveResolverInput } from "@/lib/passives";
import { AUGMENT_PARAMS } from "@/lib/augments";
import type { AugmentId } from "@/types/augments";
import { hittable } from "@entities/Enemy/hittable.testutil";

// Chain of Light (#949): with the legendary active, Radiant Strike jumps to
// up to 2 further distinct enemies at 70% damage and healing. The augments
// come from the real resolver, so the loadout gating is real.

let augments: AugmentId[] = [];
const DAMAGE = 100;
const HEAL = 40;
const setValue = vi.fn((value: object) => ({
    amount: value === smiteValues.damage ? DAMAGE : HEAL,
    crit: false,
}));
const smiteValues = vi.hoisted(() => ({ damage: {}, healing: {} }));

vi.mock("@/lib/spellValues", () => ({ SPELL_VALUES: { Smite: smiteValues } }));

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

const range = AUGMENT_PARAMS.chainOfLight.jumpRange;
const scale = AUGMENT_PARAMS.chainOfLight.jumpPct / 100;

function cast(enemies: Enemy[], target: Enemy) {
    const graphics = () => {
        const g = { lineStyle: vi.fn(), lineBetween: vi.fn(), destroy: vi.fn() };
        return Object.assign(g, { setDepth: vi.fn(() => g) });
    };
    const tween = { remove: vi.fn() };
    const scene = {
        enemies: { getChildren: () => enemies },
        add: { graphics: vi.fn(graphics) },
        tweens: { add: vi.fn(() => tween) },
    };
    const heal = vi.fn();
    const spell = new Smite({
        scene,
        player: { health: { adjustValue: heal }, shieldValue: () => 0 },
    } as unknown as SpellOptions);
    spell.effect(target);
    return { spell, scene, heal, tween };
}

const damageTo = (enemy: Enemy) => vi.mocked(enemy.hit).mock.calls.map(([params]) => params.power);

describe("Smite × Chain of Light", () => {
    beforeEach(() => {
        setValue.mockClear();
    });

    it("jumps to up to 2 further distinct enemies at 70%, nearest first", () => {
        equip(["ChainOfLight"]);
        const target = enemyAt(0);
        const near = enemyAt(range - 20);
        const next = enemyAt(2 * range - 40);
        const extra = enemyAt(3 * range - 60);
        const { heal, scene } = cast([extra, next, near, target], target);

        expect(damageTo(target)).toEqual([DAMAGE]);
        expect(damageTo(near)).toEqual([DAMAGE * scale]);
        expect(damageTo(next)).toEqual([DAMAGE * scale]);
        expect(extra.hit).not.toHaveBeenCalled();
        // Every strike heals: the primary in full, each jump at the chain scale.
        expect(heal.mock.calls.map(([amount]) => amount)).toEqual([
            HEAL,
            HEAL * scale,
            HEAL * scale,
        ]);
        expect(scene.add.graphics).toHaveBeenCalledTimes(2);
    });

    it("never strikes the same enemy twice; stops when none is left in range", () => {
        equip(["ChainOfLight"]);
        const target = enemyAt(0);
        const near = enemyAt(50);
        const far = enemyAt(50 + range + 10);
        cast([target, near, far], target);

        expect(damageTo(target)).toEqual([DAMAGE]);
        expect(damageTo(near)).toEqual([DAMAGE * scale]);
        expect(far.hit).not.toHaveBeenCalled();
    });

    it("skips dead and inactive enemies", () => {
        equip(["ChainOfLight"]);
        const target = enemyAt(0);
        const corpse = Object.assign(enemyAt(10), { alive: false });
        const pooled = Object.assign(enemyAt(20), { active: false });
        const live = enemyAt(30);
        cast([target, corpse, pooled, live], target);

        expect(corpse.hit).not.toHaveBeenCalled();
        expect(pooled.hit).not.toHaveBeenCalled();
        expect(damageTo(live)).toEqual([DAMAGE * scale]);
    });

    it.each<[string, PassiveType[], SpellType[]]>([
        ["unequipped", [], ["Smite"]],
        ["inactive: Smite not slotted", ["ChainOfLight"], ["Heal"]],
    ])("changes nothing when %s: only the target is struck", (_, passives, abilities) => {
        equip(passives, abilities);
        const target = enemyAt(0);
        const near = enemyAt(20);
        const { heal, scene } = cast([target, near], target);

        expect(damageTo(target)).toEqual([DAMAGE]);
        expect(near.hit).not.toHaveBeenCalled();
        expect(heal).toHaveBeenCalledOnce();
        expect(scene.add.graphics).not.toHaveBeenCalled();
    });

    it("stacks with Judgement: both active, every jump still strikes and heals", () => {
        equip(["ChainOfLight", "Judgement"]);
        expect(augments).toEqual(expect.arrayContaining(["chainOfLight", "judgement"]));
        const enemies = [enemyAt(0), enemyAt(40), enemyAt(80)];
        const { heal } = cast(enemies, enemies[0]!);

        // Each jump runs Smite's own strike, where Judgement's heal rule reads
        // its augment: the chained lifesteal combo.
        enemies.forEach((enemy) => expect(enemy.hit).toHaveBeenCalledOnce());
        expect(heal).toHaveBeenCalledTimes(3);
    });

    it("releases its beams in cleanup(), idempotently", () => {
        equip(["ChainOfLight"]);
        const enemies = [enemyAt(0), enemyAt(40)];
        const { spell, scene, tween } = cast(enemies, enemies[0]!);
        const beam = vi.mocked(scene.add.graphics).mock.results[0]!.value as {
            destroy: ReturnType<typeof vi.fn>;
        };

        spell.cleanup();
        spell.cleanup();

        expect(tween.remove).toHaveBeenCalledOnce();
        expect(beam.destroy).toHaveBeenCalledOnce();
    });
});
