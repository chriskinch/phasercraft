import { describe, expect, it, vi } from "vitest";
import Shatter from "./Shatter";
import Banes from "@entities/UI/Banes";
import Spell from "./Spell";
import type Enemy from "@entities/Enemy/Enemy";
import type { StatusEffect } from "@entities/UI/StatusEffects";
import type { SpellOptions } from "@/types/game";
import { scaledSpellValue } from "@/lib/spellValues";

vi.mock("./Spell", () => ({
    default: class {
        level = 1;
        constructor(config: Record<string, unknown>) {
            Object.assign(this, config);
        }
        cleanup() {}
    },
}));

function setup() {
    const spell = new Shatter({} as SpellOptions);
    spell.setValue = vi.fn(() => ({ amount: 40, crit: true }));
    const enemy = {
        alive: true,
        x: 50,
        y: 40,
        base_stats: { speed: 100 },
        stats: { speed: 100 },
        health: { adjustValue: vi.fn() },
    } as unknown as Enemy;
    const banes = Object.create(Banes.prototype) as Banes;
    const effects = new Set<StatusEffect>();
    Object.assign(banes, {
        entity: enemy,
        stunned: false,
        timers: {},
        getChildren: () => [...effects],
        remove: (effect: StatusEffect) => effects.delete(effect),
    });
    enemy.banes = banes;
    const add = (extra: Partial<StatusEffect>) => {
        const effect = {
            name: `source-${effects.size}`,
            value: {},
            duration: 5,
            ...extra,
        } as StatusEffect;
        effects.add(effect);
        banes.timers[effect.name] = { remove: vi.fn() } as unknown as Phaser.Time.TimerEvent;
        banes.calculate([...effects]);
        return effect;
    };
    return { spell, enemy, banes, effects, add };
}

describe("Shatter impact", () => {
    it.each([
        [false, false, 40],
        [true, false, 60],
        [false, true, 60],
        [true, true, 60],
    ])("slow %s / stun %s awards the bonus once", (slow, stun, damage) => {
        const { spell, enemy, banes, add } = setup();
        if (slow) add({ cc: "slow" });
        if (stun) add({ stun: true });
        spell.effect(enemy);
        expect(enemy.health.adjustValue).toHaveBeenCalledWith(-damage, "magic", true);
        expect(banes.hasSlow()).toBe(false);
        expect(banes.stunned).toBe(stun);
    });

    it("consumes all tagged slow sources and cancels their timers while preserving other modifiers", () => {
        const { spell, enemy, banes, add, effects } = setup();
        const cleanup = vi.fn();
        const first = add({ cc: "slow", onSlowConsumed: cleanup });
        const second = add({ kind: "slow" });
        const timers = [banes.timers[first.name], banes.timers[second.name]];
        const other = add({ name: "frostbolt", value: { speed: -20 } });
        spell.effect(enemy);
        expect([...effects]).toEqual([other]);
        expect(enemy.stats.speed).toBe(80);
        for (const timer of timers) expect(timer.remove).toHaveBeenCalledOnce();
        expect(cleanup).toHaveBeenCalledWith(enemy);
    });

    it("ignores an untagged speed reduction and source name", () => {
        const { spell, enemy, add, effects } = setup();
        add({ name: "frostbolt", value: { speed: -50 } });
        spell.effect(enemy);
        expect(enemy.health.adjustValue).toHaveBeenCalledWith(-40, "magic", true);
        expect(effects.size).toBe(1);
    });

    it("reads current control when a projectile arrives, including expiry before impact", () => {
        const { spell, enemy, banes, effects, add } = setup();
        const slow = add({ cc: "slow" });
        const impact = () => spell.effect(enemy);
        effects.delete(slow);
        banes.calculate([...effects]);
        impact();
        expect(enemy.health.adjustValue).toHaveBeenCalledWith(-40, "magic", true);
        add({ stun: true });
        impact();
        expect(enemy.health.adjustValue).toHaveBeenLastCalledWith(-60, "magic", true);
    });

    it("ignores a dead target and absent target", () => {
        const { spell, enemy, add, banes } = setup();
        add({ cc: "slow" });
        enemy.alive = false;
        spell.effect(enemy);
        spell.effect(undefined);
        expect(enemy.health.adjustValue).not.toHaveBeenCalled();
        expect(banes.hasSlow()).toBe(true);
    });

    it("scales power and additive bonus, preserving cost and cooldown", () => {
        const { spell } = setup();
        for (const [level, power, bonus] of [
            [1, 40, 0.5],
            [2, 54, 0.6],
            [3, 72, 0.7],
        ] as const) {
            spell.level = level;
            spell.applyLevel();
            expect(spell.shatterBonus).toBeCloseTo(bonus);
            expect(
                scaledSpellValue(
                    { base: 40, key: "magic_power" },
                    { magic_power: 0 },
                    "Shatter",
                    level
                )
            ).toBeCloseTo(power);
            expect(spell.cost).toEqual({ rage: 25, mana: 45, energy: 35 });
            expect(spell.cooldown).toBe(1);
        }
        expect(spell.projectile).toEqual({ key: "frostbolt-effect", frame: 0, speed: 400 });
        expect(spell.castRange).toBe(250);
        expect(spell.castTime).toBeUndefined();
    });

    it("registers existing ice art and inherits cleanup without new external resources", () => {
        const { spell } = setup();
        const scene = { anims: { create: vi.fn(), generateFrameNumbers: vi.fn(() => []) } };
        Object.assign(spell, { scene, on: vi.fn() });
        spell.setAnimation();
        expect(scene.anims.generateFrameNumbers).toHaveBeenCalledWith("frostbolt-effect", {
            start: 0,
            end: 24,
        });
        expect(scene.anims.create).toHaveBeenCalledWith(
            expect.objectContaining({ key: "shatter-animation" })
        );
        expect(Shatter.prototype.cleanup).toBe(Spell.prototype.cleanup);
        spell.cleanup();
        spell.cleanup();
    });
});
