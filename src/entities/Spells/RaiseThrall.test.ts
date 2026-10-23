import { describe, expect, it, vi } from "vitest";
import { Events } from "phaser";
import RaiseThrall from "./RaiseThrall";
import { spellDefDefaults, SPELL_DEFS, SPELL_ASPECTS } from "@/types/game";
import type Minion from "@entities/Minion/Minion";

function make(level: 1 | 2 | 3 = 1) {
    const events = new Events.EventEmitter();
    const minion = new Events.EventEmitter();
    const ring = { setStrokeStyle: vi.fn().mockReturnThis(), destroy: vi.fn() };
    const timer = { remove: vi.fn() };
    const dismiss = vi.fn();
    Object.assign(minion, {
        scene: {
            events,
            time: { addEvent: vi.fn(() => timer) },
            add: { circle: vi.fn(() => ring) },
            sys: { queueDepthSort: vi.fn() },
        },
        x: 0,
        y: 0,
        alive: true,
        monster: { setTint: vi.fn() },
        add: vi.fn(),
        sendToBack: vi.fn(),
        dismiss,
    });
    const scene = { events, allies: { summon: vi.fn(() => minion) } };
    const spell = Object.create(RaiseThrall.prototype) as RaiseThrall;
    Object.assign(spell, {
        ...spellDefDefaults("RaiseThrall"),
        scene,
        level,
        player: {
            x: 20,
            y: 30,
            stats: { magic_power: 100, health_max: 1000, attack_speed: 2 },
        },
    });
    spell.applyLevel();
    return { spell, scene, minion: minion as unknown as Minion, dismiss, ring, timer };
}

describe("RaiseThrall", () => {
    it("is an undead, targetless Power Infusion-tier spell with a 1 s cooldown", () => {
        expect(SPELL_DEFS.RaiseThrall).toMatchObject({
            school: "undead",
            targetKind: "none",
            cooldown: 1,
            cost: { rage: 20, mana: 100, energy: 40 },
        });
        expect(SPELL_ASPECTS.RaiseThrall).toEqual(["power", "health"]);
    });

    it("summons one thrall at the player", () => {
        const { spell, scene, minion } = make();
        spell.effect();
        expect(scene.allies.summon).toHaveBeenCalledWith(
            expect.objectContaining({ source: "RaiseThrall", cap: 1, duration: 120 }),
            spell.player
        );
        expect(spell.aura?.minion).toBe(minion);
    });

    it.each([1, 2, 3] as const)("L%s scales thrall damage and health", (level) => {
        const { spell, scene } = make(level);
        spell.effect();
        const { stats } = (scene.allies.summon.mock.calls[0] as unknown[])[0] as {
            stats: { attack_power: number; health_max: number };
        };
        expect(stats.attack_power).toBeCloseTo([60, 81, 108][level - 1]);
        expect(stats.health_max).toBeCloseTo([2000, 2700, 3600][level - 1]);
    });

    it("does nothing when Allies refuses the summon", () => {
        const { spell, scene } = make();
        scene.allies.summon.mockReturnValueOnce(null as never);
        spell.effect();
        expect(spell.aura).toBeUndefined();
    });

    it("a recast releases the previous aura", () => {
        const { spell } = make();
        spell.effect();
        const first = spell.aura!;
        spell.effect();
        expect(first.timer).toBeUndefined();
        expect(spell.aura).not.toBe(first);
    });

    it("cleanup dismisses a living thrall and releases its aura, idempotently", () => {
        const { spell, dismiss, timer } = make();
        spell.effect();
        spell.cleanup = RaiseThrall.prototype.cleanup;
        const superCleanup = vi
            .spyOn(Object.getPrototypeOf(RaiseThrall.prototype), "cleanup")
            .mockImplementation(() => {});
        spell.cleanup();
        spell.cleanup();
        expect(dismiss).toHaveBeenCalledOnce();
        expect(timer.remove).toHaveBeenCalledOnce();
        expect(spell.aura).toBeUndefined();
        superCleanup.mockRestore();
    });
});
