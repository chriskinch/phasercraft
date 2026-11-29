// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import Absolution from "./Absolution";
import { SPELL_VALUES } from "@/lib/spellValues";
import { spellSource } from "@entities/Enemy/events";
import type Enemy from "@entities/Enemy/Enemy";
import type { SpellOptions } from "@/types/game";

vi.mock("@store", () => ({
    default: { getState: () => ({ game: { stats: { magic_power: 100 } } }), dispatch: vi.fn() },
}));
vi.mock("@services/sfx", () => ({ playSfx: vi.fn() }));
// Magic power 100, L1: heal = 180 + 180 + 10 = 370, damage = 60 + 60 + 10 = 130.
vi.mock("./Spell", () => ({
    default: class {
        level = 1;
        spellType = "Absolution";
        scene!: unknown;
        player!: { isCritical(): boolean };
        constructor(config: Record<string, unknown>) {
            Object.assign(this, config);
        }
        setValue(opts: { base: number }) {
            const crit = this.player.isCritical();
            const base = opts.base + opts.base + 10;
            return { crit, amount: crit ? base * 1.5 : base };
        }
        cleanup() {}
    },
}));

const HEAL = 370;
const DAMAGE = 130;

function setup(kinds: string[] = [], crit = false) {
    const order: string[] = [];
    const graphics: {
        destroy: ReturnType<typeof vi.fn>;
        setScale: ReturnType<typeof vi.fn>;
    }[] = [];
    const tweens: { remove: ReturnType<typeof vi.fn>; config: Record<string, unknown> }[] = [];
    const makeGraphics = () => {
        const g = {
            destroy: vi.fn(),
            setDepth: vi.fn(() => g),
            setScale: vi.fn(),
            lineStyle: vi.fn(),
            strokeCircle: vi.fn(),
            fillStyle: vi.fn(),
            fillCircle: vi.fn(),
        };
        graphics.push(g);
        return g;
    };
    const enemies: Enemy[] = [];
    const scene = {
        add: { graphics: vi.fn(makeGraphics) },
        tweens: {
            add: vi.fn((config: Record<string, unknown>) => {
                const tween = { remove: vi.fn(), config };
                tweens.push(tween);
                return tween;
            }),
        },
        enemies: { getChildren: () => enemies },
    };
    const banes = {
        activeKinds: vi.fn(() => {
            order.push("count");
            return kinds;
        }),
        clearAll: vi.fn(() => order.push("clear")),
    };
    // Health.adjustValue returns the overheal: none here.
    const health = {
        adjustValue: vi.fn(() => {
            order.push("heal");
            return 0;
        }),
    };
    const player = { x: 0, y: 0, isCritical: () => crit, banes, health };
    const spell = new Absolution({
        scene,
        player,
        spellType: "Absolution",
    } as unknown as SpellOptions);
    const addEnemy = (x: number, extra: Partial<Record<string, unknown>> = {}) => {
        const enemy = {
            x,
            y: 0,
            alive: true,
            active: true,
            hit: vi.fn(),
            ...extra,
        } as unknown as Enemy;
        enemies.push(enemy);
        return enemy;
    };
    return { spell, scene, player, banes, health, order, graphics, tweens, addEnemy };
}

const hitOf = (enemy: Enemy) => (enemy.hit as ReturnType<typeof vi.fn>).mock.calls;

describe("Absolution values", () => {
    it("heals ~1.2x Heal and burns ~a third more than Fireball", () => {
        expect(SPELL_VALUES.Absolution.healing.base).toBe(SPELL_VALUES.Heal.healing.base * 1.2);
        expect(SPELL_VALUES.Absolution.damage.base).toBe(
            SPELL_VALUES.Fireball.damage.base * (4 / 3)
        );
        expect(SPELL_VALUES.Absolution.radius).toBe(100);
    });
});

describe("Absolution banes", () => {
    it("counts the kinds before clearing, then heals", () => {
        const { spell, order } = setup(["poison"]);
        spell.effect();
        expect(order).toEqual(["count", "clear", "heal"]);
    });

    it("no banes: plain heal, no bonus", () => {
        const { spell, health, banes } = setup([]);
        spell.effect();
        expect(banes.clearAll).toHaveBeenCalledTimes(1);
        expect(health.adjustValue).toHaveBeenCalledWith(HEAL, "heal", false);
    });

    it.each([
        [1, 1.25],
        [2, 1.5],
        [3, 1.75],
        [4, 2],
    ])("%i kind(s) of bane heal %fx", (n, factor) => {
        const kinds = ["poison", "burn", "slow", "weaken"].slice(0, n);
        const { spell, health } = setup(kinds);
        spell.effect();
        expect(health.adjustValue).toHaveBeenCalledWith(HEAL * factor, "heal", false);
    });

    it("passes the crit flag to the heal", () => {
        const { spell, health } = setup(["slow"], true);
        spell.effect();
        expect(health.adjustValue).toHaveBeenCalledWith(HEAL * 1.5 * 1.25, "heal", true);
    });
});

describe("Absolution damage", () => {
    it("hits living enemies within 100 px once each through Enemy.hit", () => {
        const { spell, addEnemy } = setup();
        const near = addEnemy(100);
        const far = addEnemy(101);
        const dead = addEnemy(10, { alive: false });
        const inactive = addEnemy(10, { active: false });
        spell.effect();
        expect(hitOf(near)).toEqual([
            [{ power: DAMAGE, type: "magic", crit: false, source: spellSource("Absolution") }],
        ]);
        for (const enemy of [far, dead, inactive]) expect(hitOf(enemy)).toHaveLength(0);
    });

    it("measures from the player", () => {
        const { spell, player, addEnemy } = setup();
        player.x = 500;
        const enemy = addEnemy(550);
        const away = addEnemy(0);
        spell.effect();
        expect(hitOf(enemy)).toHaveLength(1);
        expect(hitOf(away)).toHaveLength(0);
    });

    it("shrinks each hit above the pack cap", () => {
        const { spell, addEnemy } = setup();
        const pack = Array.from({ length: 10 }, () => addEnemy(10));
        spell.effect();
        expect(hitOf(pack[0]!)[0]![0].power).toBeCloseTo(DAMAGE * 0.5);
    });

    it("does not shrink at or below the cap", () => {
        const { spell, addEnemy } = setup();
        const pack = Array.from({ length: SPELL_VALUES.Absolution.cap }, () => addEnemy(10));
        spell.effect();
        expect(hitOf(pack[0]!)[0]![0].power).toBe(DAMAGE);
    });

    it("works with no enemies", () => {
        const { spell, health } = setup();
        expect(() => spell.effect()).not.toThrow();
        expect(health.adjustValue).toHaveBeenCalledTimes(1);
    });
});

describe("Absolution lifecycle", () => {
    it("draws a flash that removes itself when the tween ends", () => {
        const { spell, graphics, tweens } = setup();
        spell.effect();
        expect(graphics).toHaveLength(1);
        expect(spell.flashVfx).toHaveLength(1);
        (tweens[0]!.config.onComplete as () => void)();
        expect(graphics[0]!.destroy).toHaveBeenCalled();
        expect(spell.flashVfx).toHaveLength(0);
        expect(spell.flashTweens).toHaveLength(0);
    });

    it("cleanup releases tweens and graphics, and is idempotent", () => {
        const { spell, graphics, tweens } = setup();
        spell.effect();
        spell.effect();
        spell.cleanup();
        spell.cleanup();
        tweens.forEach((tween) => expect(tween.remove).toHaveBeenCalledTimes(1));
        graphics.forEach((g) => expect(g.destroy).toHaveBeenCalledTimes(1));
        expect(spell.flashVfx).toEqual([]);
        expect(spell.flashTweens).toEqual([]);
    });
});
