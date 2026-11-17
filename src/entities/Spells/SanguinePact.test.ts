// @vitest-environment node
import { describe, it, expect, vi } from "vitest";
import SanguinePact, { sanguinePactCost } from "./SanguinePact";
import { SPELL_DEFS } from "@/types/game";
import type { SpellLevel, SpellOptions } from "@/types/game";
import { PLAYER_DAMAGE_DEALT } from "@entities/Enemy/events";
import type { DamageSource } from "@entities/Enemy/events";

// Spell base (a Phaser Sprite) replaced with a plain class at the entity seam.
vi.mock("./Spell", () => ({
    default: class {
        constructor(config: Record<string, unknown>) {
            Object.assign(this, config);
        }
        cleanup(): void {}
    },
}));

type Timer = { delay: number; callback: () => void; callbackScope: unknown; remove: () => void };

const setup = (hp = 1000, level: SpellLevel = 1) => {
    const timers: Timer[] = [];
    // Fake emitter honouring the (event, fn, context) signature like Phaser's.
    type Handler = (this: unknown, e: unknown) => void;
    const handlers = new Map<Handler, unknown>();
    const events = {
        on: vi.fn((name: string, fn: Handler, ctx: unknown) => {
            if (name === PLAYER_DAMAGE_DEALT) handlers.set(fn, ctx);
        }),
        off: vi.fn((name: string, fn: Handler) => {
            if (name === PLAYER_DAMAGE_DEALT) handlers.delete(fn);
        }),
    };
    const emit = (amount: number, source: DamageSource) =>
        handlers.forEach((ctx, fn) =>
            fn.call(ctx, {
                target: {},
                amount,
                power: amount,
                type: "physical",
                crit: false,
                source,
            })
        );
    const scene = {
        events,
        time: {
            addEvent: vi.fn((cfg: Omit<Timer, "remove">) => {
                const t = { ...cfg, remove: vi.fn() };
                timers.push(t);
                return t;
            }),
        },
    };
    const health = {
        value: hp,
        getValue: () => health.value,
        adjustValue: vi.fn((a: number) => (health.value = Math.max(0, health.value + a))),
    };
    let active = false;
    const boons = {
        addEffect: vi.fn(() => (active = true)),
        contains: vi.fn(() => active),
    };
    const hero = { setTint: vi.fn(), clearTint: vi.fn() };
    const player = { health, boons, hero };
    const spell = new SanguinePact({ level, spellType: "SanguinePact" } as unknown as SpellOptions);
    Object.assign(spell, { scene, player });
    return {
        spell,
        scene,
        events,
        handlers,
        emit,
        timers,
        health,
        boons,
        hero,
        end: () => (active = false),
    };
};

describe("sanguinePactCost", () => {
    it.each([
        [1000, 200],
        [999, 200], // 199.8 rounded up
        [10, 2],
        [3, 1],
        [2, 1], // 0.4 -> 1, capped at current - 1
        [1, 0], // nothing to pay: still casts (agent choice)
    ])("at %i HP pays %i", (hp, cost) => {
        expect(sanguinePactCost(hp, 0.2)).toBe(cost);
    });

    it("never leaves less than 1 HP", () => {
        for (let hp = 1; hp <= 200; hp++) expect(hp - sanguinePactCost(hp, 0.2)).toBeGreaterThan(0);
    });
});

describe("SanguinePact", () => {
    it("declares a free, 20 s cooldown, self-cast blood spell", () => {
        const { spell } = setup();
        expect(SPELL_DEFS.SanguinePact.school).toBe("blood");
        expect(spell.targetKind).toBe("self");
        expect(spell.cost).toEqual({ rage: 0, mana: 0, energy: 0 });
        expect(spell.cooldown).toBe(20);
        expect(spell.duration).toBe(10);
    });

    it("pays 20% of current HP straight from health and applies the boon", () => {
        const { spell, health, boons, hero } = setup(1000);
        spell.effect();
        expect(health.adjustValue).toHaveBeenCalledWith(-200, "physical", false);
        expect(health.value).toBe(800);
        expect(boons.addEffect).toHaveBeenCalledWith(spell);
        expect(hero.setTint).toHaveBeenCalled();
    });

    it("rounds the cost up and never kills", () => {
        const low = setup(2);
        low.spell.effect();
        expect(low.health.value).toBe(1);
        expect(low.boons.addEffect).toHaveBeenCalled();
    });

    it("at 1 HP costs nothing and still applies the boon", () => {
        const { spell, health, boons } = setup(1);
        spell.effect();
        expect(health.adjustValue).not.toHaveBeenCalled();
        expect(health.value).toBe(1);
        expect(boons.addEffect).toHaveBeenCalled();
    });

    it.each([
        [1, 40],
        [2, 54],
        [3, 72],
    ] as const)("L%i boons attack and magic power by +%i%% of base", (level, pct) => {
        const { spell } = setup(1000, level);
        expect(spell.value.attack_power(200)).toBeCloseTo((200 * pct) / 100);
        expect(spell.value.magic_power(50)).toBeCloseTo((50 * pct) / 100);
        expect(Object.keys(spell.value).sort()).toEqual(["attack_power", "magic_power"]);
        expect(spell.duration).toBe(10);
    });

    it("clears the tint when the boon ends, not while it is still active", () => {
        const { spell, timers, hero, end } = setup();
        spell.effect();
        expect(timers[0]!.delay).toBe(10001);
        timers[0]!.callback.call(timers[0]!.callbackScope);
        expect(hero.clearTint).not.toHaveBeenCalled();
        end();
        timers[0]!.callback.call(timers[0]!.callbackScope);
        expect(hero.clearTint).toHaveBeenCalledTimes(1);
    });

    it("cleanup() releases the timer and is idempotent", () => {
        const { spell, timers } = setup();
        spell.effect();
        spell.cleanup();
        spell.cleanup();
        expect(timers[0]!.remove).toHaveBeenCalledTimes(1);
        expect(spell.timer).toBeUndefined();
    });

    describe("life steal", () => {
        const hits: [string, DamageSource][] = [
            ["weapon", { kind: "weapon" }],
            ["spell", { kind: "spell", id: "Smite" }],
            ["dot", { kind: "dot", id: "poison" }],
            ["minion", { kind: "minion" }],
        ];

        it.each(hits)("heals 20%% of %s damage dealt", (_name, source) => {
            const { spell, health, emit } = setup(1000);
            spell.effect();
            health.adjustValue.mockClear();
            emit(200, source);
            expect(health.adjustValue).toHaveBeenCalledWith(40, "heal", false);
        });

        it("heals nothing for a zero-amount hit", () => {
            const { spell, health, emit } = setup();
            spell.effect();
            health.adjustValue.mockClear();
            emit(0, { kind: "weapon" });
            expect(health.adjustValue).not.toHaveBeenCalled();
        });

        it("heals nothing when inactive", () => {
            const { health, emit, handlers } = setup();
            emit(100, { kind: "weapon" });
            expect(handlers.size).toBe(0);
            expect(health.adjustValue).not.toHaveBeenCalled();
        });

        it("stops healing after the pact expires", () => {
            const { spell, timers, health, emit, handlers, end } = setup();
            spell.effect();
            end();
            timers[0]!.callback.call(timers[0]!.callbackScope);
            health.adjustValue.mockClear();
            emit(100, { kind: "weapon" });
            expect(handlers.size).toBe(0);
            expect(health.adjustValue).not.toHaveBeenCalled();
        });

        it("keeps a single listener on recast", () => {
            const { spell, handlers } = setup();
            spell.effect();
            spell.effect();
            expect(handlers.size).toBe(1);
        });

        it("cleanup() releases the listener and is idempotent", () => {
            const { spell, events, handlers } = setup();
            spell.effect();
            spell.cleanup();
            spell.cleanup();
            expect(handlers.size).toBe(0);
            expect(events.off).toHaveBeenCalledWith(
                PLAYER_DAMAGE_DEALT,
                expect.any(Function),
                spell
            );
        });
    });
});
