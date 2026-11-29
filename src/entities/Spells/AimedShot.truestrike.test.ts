import { describe, it, expect, vi } from "vitest";
import AimedShot from "./AimedShot";
import Projectile from "@entities/Weapons/Projectile";
import type { PierceTarget, ProjectileTarget } from "@entities/Weapons/Projectile";
import type Enemy from "@entities/Enemy/Enemy";
import { ABILITY_SLOTS } from "@/types/game";
import type { PassiveType, SpellOptions, SpellType } from "@/types/game";
import type { PlayerName } from "@entities/Player/AssignClass";
import { resolvePassives, type PassiveResolverInput } from "@/lib/passives";
import { AUGMENT_PARAMS, augmentParams } from "@/lib/augments";
import type { AugmentId } from "@/types/augments";
import { hittable } from "@entities/Enemy/hittable.testutil";

// Truestrike: with the legendary active, Piercing Bolt's arrow continues
// through up to 2 more enemies. Augments come from the real resolver.

let augments: AugmentId[] = [];

vi.mock("./Spell", () => ({
    default: class {
        constructor(config: Record<string, unknown>) {
            Object.assign(this, config);
        }
        setValue() {
            return { amount: 100, crit: false };
        }
        augmentParams(id: AugmentId) {
            return augmentParams(augments, id);
        }
    },
}));

const slots = <T>(...ids: (T | null)[]): (T | null)[] => [
    ...ids,
    ...Array<null>(ABILITY_SLOTS - ids.length).fill(null),
];

const equip = (passives: PassiveType[], abilities: SpellType[] = ["AimedShot"]) => {
    const input: PassiveResolverInput = {
        character: "Ranger" as PlayerName,
        ascension: null,
        abilityLoadout: slots(...abilities),
        passiveLoadout: slots(...passives),
        learnedPassives: passives,
    };
    augments = resolvePassives(input).augments;
};

type TestEnemy = Enemy & PierceTarget;

const enemyAt = (x: number, y = 0): TestEnemy =>
    ({
        x,
        y,
        alive: true,
        active: true,
        body: { x: x - 8, y: y - 8, width: 16, height: 16 },
        ...hittable(),
    }) as unknown as TestEnemy;

function cast(enemies: TestEnemy[], aimed: TestEnemy) {
    const scene = { enemies: { getChildren: () => enemies } };
    const spell = new AimedShot({ scene } as unknown as SpellOptions);
    const pierce = (
        spell as unknown as {
            projectilePierce():
                | { targets(): readonly PierceTarget[]; throughPx: number; maxExtra?: number }
                | undefined;
        }
    ).projectilePierce();
    const projectile = Object.assign(Object.create(Projectile.prototype) as object, {
        x: 0,
        y: 0,
        speed: 600,
        homingTarget: aimed,
        onImpact: (target: ProjectileTarget) => spell.effect(target as Enemy),
        lastKnown: { x: aimed.x, y: aimed.y },
        pierce: pierce && {
            ...pierce,
            onPierce: (target: PierceTarget) => spell.effect(target as Enemy),
        },
        pierced: new Set(),
        extraHits: 0,
        through: null,
        destroy: vi.fn(),
        setRotation: vi.fn(),
        setDepth: vi.fn(),
    });
    const tick = (Projectile.prototype.tick as (delta: number) => void).bind(projectile);
    for (let i = 0; i < 400 && !projectile.destroy.mock.calls.length; i++) tick(16);
    return { pierce };
}

const hits = (line: TestEnemy[]) => line.map((e) => vi.mocked(e.hit).mock.calls.length);

describe("AimedShot × Truestrike", () => {
    it("continues through up to 2 extra enemies and no further", () => {
        equip(["Truestrike"]);
        const line = [enemyAt(60), enemyAt(120), enemyAt(180), enemyAt(240), enemyAt(300)];
        cast(line, line[1]!);

        expect(hits(line)).toEqual([1, 1, 1, 0, 0]);
    });

    it("reads the extra count from the augment params", () => {
        equip(["Truestrike"]);
        const { pierce } = cast([enemyAt(100)], enemyAt(100));
        expect(pierce?.maxExtra).toBe(AUGMENT_PARAMS.truestrike.extraPierce);
        expect(pierce?.throughPx).toBe(AUGMENT_PARAMS.truestrike.throughPx);
    });

    it("pierces only live enemies", () => {
        equip(["Truestrike"]);
        const corpse = Object.assign(enemyAt(60), { alive: false });
        const aimed = enemyAt(120);
        const behind = enemyAt(180);
        cast([corpse, aimed, behind], aimed);

        expect(hits([corpse, aimed, behind])).toEqual([0, 1, 1]);
    });

    it.each<[string, PassiveType[], SpellType[]]>([
        ["unequipped", [], ["AimedShot"]],
        ["inactive: Piercing Bolt not slotted", ["Truestrike"], ["Fireball"]],
    ])("changes nothing when %s: the arrow hits its target only", (_, passives, abilities) => {
        equip(passives, abilities);
        const line = [enemyAt(60), enemyAt(120), enemyAt(180)];
        const { pierce } = cast(line, line[1]!);

        expect(pierce).toBeUndefined();
        expect(hits(line)).toEqual([0, 1, 0]);
    });

    it("stacks with Hunter's Patience: both augments are active and the arrow still pierces", () => {
        equip(["Truestrike", "HuntersPatience"]);
        expect(augments).toEqual(expect.arrayContaining(["truestrike", "huntersPatience"]));
        const line = [enemyAt(60), enemyAt(120), enemyAt(180), enemyAt(240)];
        cast(line, line[1]!);

        expect(hits(line)).toEqual([1, 1, 1, 0]);
    });
});
