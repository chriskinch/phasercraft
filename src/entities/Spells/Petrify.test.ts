import { describe, it, expect, vi } from "vitest";
import Petrify, { PETRIFY_TINT } from "./Petrify";
import Banes from "@entities/UI/Banes";
import type Enemy from "@entities/Enemy/Enemy";
import type { SpellOptions } from "@/types/game";

// Spell base (a Phaser Sprite) replaced with a plain class at the entity seam.
vi.mock("./Spell", () => ({
    default: class {
        constructor(config: Record<string, unknown>) {
            Object.assign(this, config);
        }
        cleanup(): void {}
    },
}));

type Timer = {
    delay: number;
    callback: (...a: unknown[]) => void;
    callbackScope: unknown;
    args?: unknown[];
    remove: ReturnType<typeof vi.fn>;
};

const makeScene = () => {
    const timers: Timer[] = [];
    const scene = {
        time: {
            addEvent: vi.fn((cfg: Omit<Timer, "remove">) => {
                const t = { ...cfg, remove: vi.fn() };
                timers.push(t);
                return t;
            }),
        },
    };
    return { scene, timers, fire: (t: Timer) => t.callback.apply(t.callbackScope, t.args ?? []) };
};

const makeEnemy = (scene: unknown, cc_duration_mult = 1) => {
    const enemy = {
        alive: true,
        cc_duration_mult,
        base_stats: { speed: 50 },
        stats: { speed: 50 },
        health: { adjustValue: vi.fn() },
        monster: { setTint: vi.fn(), clearTint: vi.fn() },
    } as unknown as Enemy;
    const banes = Object.create(Banes.prototype) as Banes;
    const children = new Set<unknown>();
    Object.assign(banes, {
        scene,
        entity: enemy,
        timers: {},
        add: (c: unknown) => children.add(c),
        remove: (c: unknown) => children.delete(c),
        contains: (c: unknown) => children.has(c),
        getChildren: () => [...children],
    });
    enemy.banes = banes;
    return enemy;
};

const setup = (level = 1, mult = 1) => {
    const s = makeScene();
    const spell = new Petrify({ level } as SpellOptions);
    Object.assign(spell, { scene: s.scene, name: "petrify", level, spellType: "Petrify" });
    spell.applyLevel();
    return { ...s, spell, enemy: makeEnemy(s.scene, mult) };
};

describe("Petrify", () => {
    it("consumption removes the bane, its source tint and pending tint timer", () => {
        const { spell, enemy, timers } = setup();
        spell.effect(enemy);
        expect(enemy.banes.consumeAll()).toBe(1);
        expect(enemy.banes.contains(spell)).toBe(false);
        expect(timers[0]!.remove).toHaveBeenCalledOnce();
        expect(timers[1]!.remove).toHaveBeenCalledOnce();
        expect(spell.timers.size).toBe(0);
        expect(enemy.monster.clearTint).toHaveBeenCalledOnce();
        expect(enemy.banes.consumeAll()).toBe(0);
        expect(enemy.monster.clearTint).toHaveBeenCalledOnce();
    });

    it("freezes the target as a full stun, tinted, with a 20 s cooldown and no damage", () => {
        const { spell, enemy, timers } = setup();
        spell.effect(enemy);
        expect(enemy.banes.frozen).toBe(true);
        expect(enemy.banes.stunned).toBe(true);
        expect(enemy.monster.setTint).toHaveBeenCalledWith(PETRIFY_TINT);
        expect(enemy.health.adjustValue).not.toHaveBeenCalled();
        expect(timers[0]!.delay).toBe(4000);
        expect(spell.cooldown).toBe(20);
    });

    it("damage does not break the freeze", () => {
        const { spell, enemy } = setup();
        spell.effect(enemy);
        enemy.health.adjustValue(-500, "physical");
        expect(enemy.banes.frozen).toBe(true);
    });

    it("scales duration with level (x1, x1.35, x1.8)", () => {
        expect(setup(1).spell.duration).toBeCloseTo(4);
        expect(setup(2).spell.duration).toBeCloseTo(5.4);
        expect(setup(3).spell.duration).toBeCloseTo(7.2);
    });

    it("halves the duration on a boss", () => {
        const { spell, enemy, timers } = setup(1, 0.5);
        spell.effect(enemy);
        expect(timers[0]!.delay).toBe(2000);
        expect(timers[1]!.delay).toBe(2001);
    });

    it("recast refreshes instead of stacking", () => {
        const { spell, enemy, timers } = setup();
        spell.effect(enemy);
        spell.effect(enemy);
        expect(enemy.banes.getChildren()).toHaveLength(1);
        expect(timers[0]!.remove).toHaveBeenCalled();
        expect(timers[2]!.remove).not.toHaveBeenCalled();
        expect(spell.timers.size).toBe(1);
    });

    it("thaws and clears the tint on expiry", () => {
        const { spell, enemy, timers, fire } = setup();
        spell.effect(enemy);
        fire(timers[0]!);
        expect(enemy.banes.frozen).toBe(false);
        fire(timers[1]!);
        expect(enemy.monster.clearTint).toHaveBeenCalled();
        expect(spell.timers.size).toBe(0);
    });

    it("ignores a dead target and leaves a dead enemy's tint alone", () => {
        const { spell, enemy, timers, fire } = setup();
        enemy.alive = false;
        spell.effect(enemy);
        expect(enemy.monster.setTint).not.toHaveBeenCalled();
        enemy.alive = true;
        spell.effect(enemy);
        enemy.alive = false;
        fire(timers[1]!);
        expect(enemy.monster.clearTint).not.toHaveBeenCalled();
    });

    it("cleanup releases pending timers (idempotent)", () => {
        const { spell, enemy, timers } = setup();
        spell.effect(enemy);
        spell.cleanup();
        spell.cleanup();
        expect(timers[1]!.remove).toHaveBeenCalledTimes(1);
        expect(spell.timers.size).toBe(0);
    });

    it("cleanup mid-freeze clears the tint of a live enemy once, not a dead one", () => {
        const { spell, enemy, scene } = setup();
        const dead = makeEnemy(scene);
        spell.effect(enemy);
        spell.effect(dead);
        dead.alive = false;
        spell.cleanup();
        spell.cleanup();
        expect(enemy.monster.clearTint).toHaveBeenCalledTimes(1);
        expect(dead.monster.clearTint).not.toHaveBeenCalled();
    });
});
