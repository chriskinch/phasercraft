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

// Glacial Spike (#951): with the legendary active, Frostbolt's bolt pierces;
// every enemy in its path takes the full effect (damage, the slow). The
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

type TestEnemy = Enemy & PierceTarget & { effects: { apply: ReturnType<typeof vi.fn> } };

const enemyAt = (x: number, y = 0): TestEnemy =>
    ({
        x,
        y,
        alive: true,
        active: true,
        body: { x: x - 8, y: y - 8, width: 16, height: 16 },
        ...hittable(),
        effects: { apply: vi.fn(), has: vi.fn(() => false), hasCC: vi.fn(() => false) },
        monster: { setTint: vi.fn(), clearTint: vi.fn() },
    }) as unknown as TestEnemy;

function cast(enemies: TestEnemy[], aimed: TestEnemy) {
    const scene = {
        time: { addEvent: vi.fn(() => ({ remove: vi.fn() })) },
        enemies: { getChildren: () => enemies },
    };
    const spell = new Frostbolt({ scene } as unknown as SpellOptions);
    // The pierce hook as Spell.launchProjectile reads it, driving a real
    // Projectile's flight from the player at (0, 0).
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
    return { spell, pierce };
}

const slowOf = (enemy: TestEnemy) =>
    enemy.effects.apply.mock.calls.find(([effect]) => effect.id === "frostbolt")?.[0] as
        | { durationMs: number; stats: { speed: (base: number) => number } }
        | undefined;

describe("Frostbolt × Glacial Spike", () => {
    beforeEach(() => {
        setValue.mockClear();
    });

    it("passes through and hits and slows every enemy in its path", () => {
        equip(["GlacialSpike"]);
        const line = [enemyAt(60), enemyAt(120), enemyAt(200), enemyAt(300)];
        const off = enemyAt(120, 80);
        cast([...line, off], line[1]!);

        for (const enemy of line) {
            expect(enemy.hit).toHaveBeenCalledOnce();
            expect(slowOf(enemy)?.stats.speed(100)).toBe(-50);
        }
        expect(off.hit).not.toHaveBeenCalled();
        expect(off.effects.apply).not.toHaveBeenCalled();
        // Each hit rolls its own crit against its own target (Brittle).
        expect(setValue.mock.calls.map(([, target]) => target)).toEqual(line);
    });

    it("flies the param's distance past its target", () => {
        equip(["GlacialSpike"]);
        const aimed = enemyAt(100);
        const inRange = enemyAt(100 + AUGMENT_PARAMS.glacialSpike.throughPx - 10);
        const beyond = enemyAt(100 + AUGMENT_PARAMS.glacialSpike.throughPx + 20);
        const { pierce } = cast([aimed, inRange, beyond], aimed);

        expect(pierce?.throughPx).toBe(AUGMENT_PARAMS.glacialSpike.throughPx);
        expect(inRange.hit).toHaveBeenCalledOnce();
        expect(beyond.hit).not.toHaveBeenCalled();
    });

    it("pierces only live enemies", () => {
        equip(["GlacialSpike"]);
        const corpse = Object.assign(enemyAt(60), { alive: false });
        const aimed = enemyAt(120);
        cast([corpse, aimed], aimed);

        expect(corpse.hit).not.toHaveBeenCalled();
        expect(aimed.hit).toHaveBeenCalledOnce();
    });

    it.each<[string, PassiveType[], SpellType[]]>([
        ["unequipped", [], ["Frostbolt"]],
        ["inactive: Frostbolt not slotted", ["GlacialSpike"], ["Fireball"]],
    ])("changes nothing when %s: the bolt hits its target only", (_, passives, abilities) => {
        equip(passives, abilities);
        const line = [enemyAt(60), enemyAt(120), enemyAt(200)];
        const { pierce } = cast(line, line[1]!);

        expect(pierce).toBeUndefined();
        expect(line.map((enemy) => vi.mocked(enemy.hit).mock.calls.length)).toEqual([0, 1, 0]);
    });

    it("stacks with Frozen Solid: every pierced enemy still takes the full hit", () => {
        equip(["GlacialSpike", "FrozenSolid"]);
        expect(augments).toEqual(expect.arrayContaining(["glacialSpike", "frozenSolid"]));
        const line = [enemyAt(60), enemyAt(120), enemyAt(200)];
        cast(line, line[1]!);

        // Each pierced hit runs Frostbolt's own per-hit effect, where Frozen
        // Solid's freeze-the-slowed rule reads its augment.
        for (const enemy of line) {
            expect(enemy.hit).toHaveBeenCalledOnce();
            expect(slowOf(enemy)).toBeDefined();
        }
    });

    it("stacks with Deep Chill: every pierced enemy takes the stronger slow", () => {
        equip(["GlacialSpike", "DeepChill"]);
        const line = [enemyAt(60), enemyAt(120)];
        cast(line, line[1]!);

        const strength = 1 + AUGMENT_PARAMS.deepChill.schoolSlowStrengthPct / 100;
        for (const enemy of line) expect(slowOf(enemy)?.stats.speed(100)).toBe(-50 * strength);
    });

    it("clears each pierced enemy's own tint when its slow expires", () => {
        equip(["GlacialSpike"]);
        const line = [enemyAt(60), enemyAt(120)];
        const scene = {
            time: {
                addEvent: vi.fn((config: { callback: () => void }) => ({
                    ...config,
                    remove: vi.fn(),
                })),
            },
            enemies: { getChildren: () => line },
        };
        const spell = new Frostbolt({ scene } as unknown as SpellOptions);
        spell.target = line[1];
        line.forEach((enemy) => spell.effect(enemy));
        const [first] = scene.time.addEvent.mock.results.map(
            (r) => r.value as { callback: () => void }
        );
        first!.callback();

        expect(line[0]!.monster.clearTint).toHaveBeenCalledOnce();
        expect(line[1]!.monster.clearTint).not.toHaveBeenCalled();
    });
});
