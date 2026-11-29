import { beforeEach, describe, expect, it, vi } from "vitest";
import Frostbolt from "./Frostbolt";
import Projectile from "@entities/Weapons/Projectile";
import type { PierceTarget, ProjectileTarget } from "@entities/Weapons/Projectile";
import type Enemy from "@entities/Enemy/Enemy";
import { ABILITY_SLOTS } from "@/types/game";
import type { PassiveType, SpellOptions, SpellType } from "@/types/game";
import type { PlayerName } from "@entities/Player/AssignClass";
import { resolvePassives, type PassiveResolverInput } from "@/lib/passives";
import { AUGMENT_PARAMS, augmentParams, schoolBonuses } from "@/lib/augments";
import type { AugmentId } from "@/types/augments";
import { hittable } from "@entities/Enemy/hittable.testutil";

// Frozen Solid (#952): with the legendary active, a Frostbolt hit on an
// already-slowed enemy freezes it and consumes the slow. The
// augments come from the real resolver, so the loadout gating is real.

let augments: AugmentId[] = [];
const setValue = vi.fn((_value: unknown, _target?: unknown) => ({ amount: 20, crit: false }));

vi.mock("./Spell", () => ({
    default: class {
        constructor(config: Record<string, unknown>) {
            Object.assign(this, config);
        }
        setValue(value: unknown, target?: unknown) {
            return setValue(value, target);
        }
        augmentParams(id: AugmentId) {
            return augmentParams(augments, id);
        }
        cleanup() {}
    },
}));

// The frost school bonuses (Deep Chill) from the same active augments.
vi.mock("@helpers/playerAugments", () => ({
    playerSchoolBonuses: (school: Parameters<typeof schoolBonuses>[1]) =>
        schoolBonuses(augments, school),
}));

const slots = <T>(...ids: (T | null)[]): (T | null)[] => [
    ...ids,
    ...Array<null>(ABILITY_SLOTS - ids.length).fill(null),
];

// A Mage with `abilities` slotted and `passives` equipped.
const equip = (passives: PassiveType[], abilities: SpellType[] = ["Frostbolt"]) => {
    const input: PassiveResolverInput = {
        character: "Mage" as PlayerName,
        ascension: null,
        abilityLoadout: slots(...abilities),
        passiveLoadout: slots(...passives),
        learnedPassives: passives,
    };
    augments = resolvePassives(input).augments;
};

type Effects = {
    apply: ReturnType<typeof vi.fn>;
    consume: ReturnType<typeof vi.fn>;
    has: ReturnType<typeof vi.fn>;
    hasCC: ReturnType<typeof vi.fn>;
};
type TestEnemy = Enemy & PierceTarget & { effects: Effects };

const enemyAt = (x: number, slowed = false, ccMult = 1): TestEnemy =>
    ({
        x,
        y: 0,
        alive: true,
        active: true,
        cc_duration_mult: ccMult,
        body: { x: x - 8, y: -8, width: 16, height: 16 },
        ...hittable(),
        effects: {
            apply: vi.fn(),
            consume: vi.fn(),
            has: vi.fn(() => false),
            hasCC: vi.fn((cc: string) => slowed && cc === "slow"),
        },
        monster: { setTint: vi.fn(), clearTint: vi.fn() },
    }) as unknown as TestEnemy;

function cast(enemies: TestEnemy[], aimed: TestEnemy) {
    const scene = {
        time: { addEvent: vi.fn(() => ({ remove: vi.fn() })) },
        enemies: { getChildren: () => enemies },
    };
    const spell = new Frostbolt({ scene } as unknown as SpellOptions);
    const pierce = (
        spell as unknown as {
            projectilePierce():
                | { targets(): readonly PierceTarget[]; throughPx: number }
                | undefined;
        }
    ).projectilePierce();
    const projectile = Object.assign(Object.create(Projectile.prototype) as object, {
        x: 0,
        y: 0,
        speed: 400,
        homingTarget: aimed,
        onImpact: (target: ProjectileTarget) => spell.effect(target as Enemy),
        lastKnown: { x: aimed.x, y: aimed.y },
        pierce: pierce && {
            ...pierce,
            onPierce: (target: PierceTarget) => spell.effect(target as Enemy),
        },
        pierced: new Set(),
        through: null,
        destroy: vi.fn(),
        setRotation: vi.fn(),
        setDepth: vi.fn(),
    });
    const tick = (Projectile.prototype.tick as (delta: number) => void).bind(projectile);
    for (let i = 0; i < 200 && !projectile.destroy.mock.calls.length; i++) tick(16);
    return { spell };
}

const applied = (enemy: TestEnemy, id: string) =>
    enemy.effects.apply.mock.calls.find(([effect]) => effect.id === id)?.[0] as
        | { durationMs: number }
        | undefined;

describe("Frostbolt x Frozen Solid", () => {
    beforeEach(() => {
        setValue.mockClear();
    });

    it("freezes a slowed enemy for 1 s and consumes the slow", () => {
        equip(["FrozenSolid"]);
        const target = enemyAt(100, true);
        cast([target], target);

        expect(target.hit).toHaveBeenCalledOnce();
        expect(target.effects.consume).toHaveBeenCalledWith({ where: expect.any(Function) });
        expect(applied(target, "frozen")?.durationMs).toBe(
            AUGMENT_PARAMS.frozenSolid.freezeSec * 1000
        );
        expect(applied(target, "frostbolt")).toBeUndefined();
    });

    it("only slows an unslowed enemy", () => {
        equip(["FrozenSolid"]);
        const target = enemyAt(100);
        cast([target], target);

        expect(applied(target, "frostbolt")).toBeDefined();
        expect(applied(target, "frozen")).toBeUndefined();
        expect(target.effects.consume).not.toHaveBeenCalled();
    });

    it("consumes only slow effects", () => {
        equip(["FrozenSolid"]);
        const target = enemyAt(100, true);
        cast([target], target);
        const { where } = target.effects.consume.mock.calls[0]![0] as {
            where: (def: { cc?: string }) => boolean;
        };
        expect(where({ cc: "slow" })).toBe(true);
        expect(where({ cc: "root" })).toBe(false);
    });

    it("drops the old slow's tint timer so it cannot clear the freeze tint", () => {
        equip(["FrozenSolid"]);
        const timers: { remove: ReturnType<typeof vi.fn> }[] = [];
        const scene = {
            time: {
                addEvent: vi.fn(() => {
                    const timer = { remove: vi.fn() };
                    timers.push(timer);
                    return timer;
                }),
            },
        };
        const spell = new Frostbolt({ scene } as unknown as SpellOptions);
        const target = enemyAt(100);
        spell.effect(target); // slow lands with its tint timer
        // The slow is now present; consuming it runs its onConsumed callback.
        (target.effects.hasCC as ReturnType<typeof vi.fn>).mockReturnValue(true);
        target.effects.consume.mockImplementation(() => {
            const slow = applied(target, "frostbolt") as unknown as { onConsumed(): void };
            slow.onConsumed();
        });
        target.monster.clearTint = vi.fn();
        spell.effect(target); // freezes

        expect(timers[0]!.remove).toHaveBeenCalled();
        expect(target.monster.clearTint).not.toHaveBeenCalled();
        expect(target.monster.setTint).toHaveBeenCalledTimes(2);
    });

    it("leaves boss resistance to the cc effect and the tint timer", () => {
        equip(["FrozenSolid"]);
        const boss = enemyAt(100, true, 0.5);
        const scene = { time: { addEvent: vi.fn(() => ({ remove: vi.fn() })) } };
        const spell = new Frostbolt({ scene } as unknown as SpellOptions);
        spell.effect(boss);

        // The frozen effect is cc-tagged (Effects scales it by cc_duration_mult);
        // the tint timer uses the same resisted duration.
        expect(applied(boss, "frozen")?.durationMs).toBe(1000);
        expect(scene.time.addEvent).toHaveBeenCalledWith(expect.objectContaining({ delay: 501 }));
    });

    it("does nothing extra when Frostbolt is not in the loadout", () => {
        equip(["FrozenSolid"], ["Fireball"]);
        const target = enemyAt(100, true);
        cast([target], target);

        expect(applied(target, "frozen")).toBeUndefined();
        expect(applied(target, "frostbolt")).toBeDefined();
    });

    it("does nothing extra without the passive", () => {
        equip([]);
        const target = enemyAt(100, true);
        cast([target], target);

        expect(applied(target, "frozen")).toBeUndefined();
        expect(applied(target, "frostbolt")).toBeDefined();
    });

    it("stacks with Glacial Spike: a pierce freezes slowed enemies in the line and slows the rest", () => {
        equip(["FrozenSolid", "GlacialSpike"]);
        const line = [enemyAt(60, true), enemyAt(120), enemyAt(200, true)];
        cast(line, line[1]!);

        expect(applied(line[0]!, "frozen")).toBeDefined();
        expect(applied(line[1]!, "frostbolt")).toBeDefined();
        expect(applied(line[1]!, "frozen")).toBeUndefined();
        expect(applied(line[2]!, "frozen")).toBeDefined();
        for (const enemy of line) expect(enemy.hit).toHaveBeenCalledOnce();
    });
});
