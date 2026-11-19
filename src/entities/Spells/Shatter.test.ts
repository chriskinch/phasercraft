import { describe, expect, it, vi } from "vitest";
import Shatter from "./Shatter";
import Spell from "./Spell";
import Enemy from "@entities/Enemy/Enemy";
import { attachEffects, fakeClock } from "@entities/Effects/testEffects";
import type { EffectId, EffectRequest } from "@entities/Effects/effectDefs";
import type { SpellOptions } from "@/types/game";
import { scaledSpellValue } from "@/lib/spellValues";
import { hittable } from "@entities/Enemy/hittable.testutil";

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
    const enemy = Object.create(Enemy.prototype) as Enemy;
    Object.assign(enemy, {
        alive: true,
        x: 50,
        y: 40,
        base_stats: { speed: 100 },
        stats: { speed: 100 },
        ...hittable(),
    });
    const clock = fakeClock();
    const effects = attachEffects(enemy, clock.clock);
    const add = (id: EffectId, extra: Partial<EffectRequest> = {}) =>
        effects.apply({ id, durationMs: 5000, ...extra });
    return { spell, enemy, effects, clock, add };
}

describe("Shatter effect", () => {
    it.each([
        [false, false, 40],
        [true, false, 60],
        [false, true, 60],
        [true, true, 60],
    ])("slow %s / stun %s awards the bonus once", (slow, stun, damage) => {
        const { spell, enemy, add } = setup();
        if (slow) add("frostbolt");
        if (stun) add("battle-stomp");
        spell.effect(enemy);
        expect(enemy.health.adjustValue).toHaveBeenCalledWith(-damage, "magic", true);
        expect(enemy.isSlowed()).toBe(false);
        expect(enemy.isStunned()).toBe(stun);
    });

    it("consumes all tagged slow sources and cancels their timers while preserving other modifiers", () => {
        const { spell, enemy, add, effects, clock } = setup();
        const cleanup = vi.fn();
        add("frostbolt", { onConsumed: cleanup });
        add("thrall-slow");
        const timers = [...clock.timers];
        add("enfeeble", { stats: { speed: -20 } });
        spell.effect(enemy);
        expect(effects.list().map(({ def }) => def.id)).toEqual(["enfeeble"]);
        expect(enemy.stats.speed).toBe(80);
        for (const timer of timers) expect(timer.remove).toHaveBeenCalledOnce();
        expect(cleanup).toHaveBeenCalledOnce();
    });

    it("ignores an untagged speed reduction and source name", () => {
        const { spell, enemy, add, effects } = setup();
        add("enfeeble", { stats: { speed: -50 } });
        spell.effect(enemy);
        expect(enemy.health.adjustValue).toHaveBeenCalledWith(-40, "magic", true);
        expect(effects.list()).toHaveLength(1);
    });

    it("reads current control when cast, including expiry before casting", () => {
        const { spell, enemy, clock, add } = setup();
        add("frostbolt");
        const castEffect = () => spell.effect(enemy);
        clock.expireAll();
        castEffect();
        expect(enemy.health.adjustValue).toHaveBeenCalledWith(-40, "magic", true);
        add("battle-stomp");
        castEffect();
        expect(enemy.health.adjustValue).toHaveBeenLastCalledWith(-60, "magic", true);
    });

    it("ignores a dead target and absent target", () => {
        const { spell, enemy, add } = setup();
        add("frostbolt");
        enemy.alive = false;
        spell.effect(enemy);
        spell.effect(undefined);
        expect(enemy.health.adjustValue).not.toHaveBeenCalled();
        expect(enemy.isSlowed()).toBe(true);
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
            expect(spell.cost).toEqual({ rage: 25, mana: 60, energy: 35 });
            expect(spell.cooldown).toBe(1);
        }
        expect(spell.projectile).toBeUndefined();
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
