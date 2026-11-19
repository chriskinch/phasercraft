import { describe, it, expect, vi } from "vitest";
import Verdict from "./Verdict";
import Spell from "./Spell";
import CastingController from "./CastingController";
import { SPELL_VALUES } from "@/lib/spellValues";
import { SPELL_DEFS, type SpellOptions } from "@/types/game";

// Replace the Sprite/button seam, retaining the real resource/cooldown cast path.
vi.mock("./Spell", async (importActual) => {
    const actual = await importActual<typeof import("./Spell")>();
    class SpellStub {
        level = 1;
        slotState = "primary";
        constructor(config: Record<string, unknown>) {
            Object.assign(this, config);
        }
        cleanup() {}
    }
    for (const key of ["castSpell", "stateEffect", "startCooldown"] as const) {
        Object.defineProperty(SpellStub.prototype, key, {
            value: Object.getOwnPropertyDescriptor(actual.default.prototype, key)!.value,
        });
    }
    return { default: SpellStub };
});

function fixture(weakened = false) {
    const enemy = {
        x: 200,
        y: 100,
        alive: true,
        hit: vi.fn(),
        banes: { hasKind: vi.fn(() => weakened) },
        effects: { apply: vi.fn() },
    };
    const timers: { callback: () => void; remove: ReturnType<typeof vi.fn> }[] = [];
    const scene = {
        selected: enemy,
        events: { emit: vi.fn() },
        time: {
            delayedCall: vi.fn(
                (_delay: number, callback: () => void, _args: unknown[], scope: unknown) => {
                    const timer = { callback: () => callback.call(scope), remove: vi.fn() };
                    timers.push(timer);
                    return timer;
                }
            ),
        },
    };
    const player = {
        x: 0,
        y: 100,
        alive: true,
        idle: vi.fn(),
        resource: { adjustValue: vi.fn() },
    };
    const spell = new Verdict({ scene, player } as unknown as SpellOptions);
    Object.assign(spell, {
        typedCost: 60,
        checkReady: vi.fn(() => true),
        setCooldown: vi.fn(),
        onPrimed: vi.fn(),
        onPrimeCleared: vi.fn(),
        setValue: vi.fn(() => ({ amount: 100, crit: true })),
        showImpact: vi.fn(),
    });
    const controller = Object.create(CastingController.prototype) as CastingController;
    Object.assign(controller, { scene, player, primed: null, pending: null, casting: null });
    return { spell, enemy, player, scene, controller, timers };
}

describe("Verdict", () => {
    it("uses the approved wind-up, range, resource tier and level-one damage", () => {
        const { spell } = fixture();
        expect(spell.castTime).toBe(0.75);
        expect(spell.castRange).toBe(300);
        expect(spell.cooldown).toBe(6);
        expect(spell.cost).toEqual({ rage: 35, mana: 85, energy: 45 });
        expect(SPELL_VALUES.Verdict.damage).toEqual({ base: 120, key: "magic_power" });
    });

    it("waits for the wind-up, then directly hits and stuns without a projectile or healing", () => {
        const { spell, enemy, player, controller, timers, scene } = fixture();
        expect(spell.projectile).toBeUndefined();
        expect(spell.targetKind).toBe("enemy");
        expect(spell.castTime).toBeGreaterThan(0);
        controller.request(spell);
        expect(enemy.hit).not.toHaveBeenCalled();
        expect(player.resource.adjustValue).not.toHaveBeenCalled();
        expect(scene.time.delayedCall).toHaveBeenCalledWith(
            spell.castTime! * 1000,
            expect.any(Function),
            [],
            controller
        );
        timers[0]!.callback();
        expect(enemy.hit).toHaveBeenCalledWith({
            power: 100,
            type: "magic",
            crit: true,
            source: { kind: "spell", id: "Verdict" },
        });
        expect(enemy.effects.apply).toHaveBeenCalledWith({
            id: "verdict",
            source: spell,
            durationMs: spell.duration * 1000,
        });
        expect(player.resource.adjustValue).toHaveBeenCalledExactlyOnceWith(-60);
        expect(spell.showImpact).toHaveBeenCalledWith(enemy.x, enemy.y);
    });

    it.each([false, true])("reacts only to the weaken tag (present: %s)", (weakened) => {
        const { spell, enemy } = fixture(weakened);
        spell.effect(enemy as never);
        expect(enemy.banes.hasKind).toHaveBeenCalledWith("weaken");
        expect(enemy.hit).toHaveBeenCalledWith({
            power: weakened ? 130 : 100,
            type: "magic",
            crit: true,
            source: { kind: "spell", id: "Verdict" },
        });
    });

    it("spends nothing and removes the wind-up timer on interruption", () => {
        const { spell, enemy, player, controller, timers } = fixture();
        controller.request(spell);
        controller.interruptForMove();
        expect(timers[0]!.remove).toHaveBeenCalledOnce();
        expect(enemy.hit).not.toHaveBeenCalled();
        expect(player.resource.adjustValue).not.toHaveBeenCalled();
    });

    it("does not hit a dead target or apply a stun after a lethal hit", () => {
        const { spell, enemy } = fixture();
        enemy.alive = false;
        spell.effect(enemy as never);
        expect(enemy.hit).not.toHaveBeenCalled();
        enemy.alive = true;
        enemy.hit.mockImplementation(() => {
            enemy.alive = false;
        });
        spell.effect(enemy as never);
        expect(enemy.effects.apply).not.toHaveBeenCalled();
    });

    it("recomputes stun duration from its base at each level without changing cost or cooldown", () => {
        const { spell } = fixture();
        for (const level of [3, 1, 2] as const) {
            spell.level = level;
            spell.applyLevel();
            expect(spell.duration).toBe(
                SPELL_VALUES.Verdict.duration * SPELL_DEFS.Verdict.scaling.duration![level]
            );
            expect(spell.cost).toEqual(SPELL_DEFS.Verdict.cost);
            expect(spell.cooldown).toBe(SPELL_DEFS.Verdict.cooldown);
        }
    });

    it("releases its impact tween and graphic idempotently, including after destruction", () => {
        const { spell } = fixture();
        const tween = { remove: vi.fn() };
        const graphic = { destroy: vi.fn() };
        Object.assign(spell, { impactTween: tween, impactGraphic: graphic });
        const base = vi.spyOn(Spell.prototype, "cleanup");
        spell.cleanup();
        Object.assign(spell, { scene: undefined });
        spell.cleanup();
        expect(tween.remove).toHaveBeenCalledOnce();
        expect(graphic.destroy).toHaveBeenCalledOnce();
        expect(base).toHaveBeenCalledTimes(2);
    });
});
