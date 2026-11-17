import { describe, expect, it, vi } from "vitest";
import Rewind from "./Rewind";
import store from "@store";
import { setBaseStats } from "@store/gameReducer";
import Boons from "@entities/UI/Boons";
import type { StatusEffect } from "@entities/UI/StatusEffects";
import { SPELL_DEFS, SPELL_RECIPES, spellCooldown, type SpellOptions } from "@/types/game";
import { canLearn } from "@/lib/classKits";

vi.mock("./Spell", () => ({
    default: class {
        level = 1;
        constructor(config: Record<string, unknown>) {
            Object.assign(this, config);
        }
        cleanup() {}
    },
}));

function setup(currentHealth = 100, recordedHealth = 300) {
    store.dispatch(setBaseStats({ attack_power: 100, magic_power: 50 }));
    const timers: {
        config: Phaser.Types.Time.TimerEventConfig;
        remove: ReturnType<typeof vi.fn>;
        reset: ReturnType<typeof vi.fn>;
        fire(): void;
    }[] = [];
    const tintTimers: typeof timers = [];
    const graphics: { destroy: ReturnType<typeof vi.fn> }[] = [];
    const tweens: { remove: ReturnType<typeof vi.fn>; onComplete: () => void }[] = [];
    const scene = {
        time: {
            now: 10000,
            addEvent: vi.fn((config: Phaser.Types.Time.TimerEventConfig) => {
                const timer = {
                    ...config,
                    config,
                    remove: vi.fn(),
                    reset: vi.fn(),
                    fire: () => config.callback!.apply(config.callbackScope, config.args ?? []),
                };
                (config.callbackScope === boons ? timers : tintTimers).push(timer);
                return timer;
            }),
        },
        add: {
            graphics: vi.fn(() => {
                const g = {
                    setDepth: vi.fn(() => g),
                    lineStyle: vi.fn(() => g),
                    strokeCircle: vi.fn(() => g),
                    setScale: vi.fn(),
                    destroy: vi.fn(),
                };
                graphics.push(g);
                return g;
            }),
        },
        tweens: {
            add: vi.fn((config: { onComplete: () => void }) => {
                const tween = { remove: vi.fn(), onComplete: config.onComplete };
                tweens.push(tween);
                return tween;
            }),
        },
    };
    const children: StatusEffect[] = [];
    const boons = Object.create(Boons.prototype) as Boons;
    Object.assign(boons, {
        scene,
        timers: {},
        add: (effect: StatusEffect) => {
            if (!children.includes(effect)) children.push(effect);
        },
        remove: (effect: StatusEffect) => {
            const index = children.indexOf(effect);
            if (index >= 0) children.splice(index, 1);
        },
        contains: (effect: StatusEffect) => children.includes(effect),
        getChildren: () => children,
    });
    const snapshot = { health: recordedHealth, x: 40, y: 50 };
    const player = {
        alive: true,
        x: 10,
        y: 20,
        health: { stats: { max: 1000 }, getValue: () => currentHealth, setValue: vi.fn() },
        history: { sampleAt: vi.fn((_msAgo: number) => snapshot) },
        banes: { clearAll: vi.fn() },
        boons,
        hero: {
            tintTopLeft: 0xffffff,
            tintTopRight: 0xffffff,
            tintBottomLeft: 0xffffff,
            tintBottomRight: 0xffffff,
            setTint: vi.fn((tint: number) => {
                const hero = player.hero;
                hero.tintTopLeft =
                    hero.tintTopRight =
                    hero.tintBottomLeft =
                    hero.tintBottomRight =
                        tint;
            }),
            clearTint: vi.fn(() => {
                const hero = player.hero;
                hero.tintTopLeft =
                    hero.tintTopRight =
                    hero.tintBottomLeft =
                    hero.tintBottomRight =
                        0xffffff;
            }),
        },
        restorePosition: vi.fn(() => {
            player.x = 40;
            player.y = 50;
        }),
    };
    const spell = new Rewind({ scene, player } as unknown as SpellOptions);
    return { spell, player, scene, snapshot, graphics, tweens, timers, tintTimers };
}

describe("Rewind", () => {
    it("restores health and position and clears every debuff", () => {
        const { spell, player, snapshot, scene } = setup();
        spell.effect();
        expect(player.history.sampleAt).toHaveBeenCalledWith(4000);
        expect(player.health.setValue).toHaveBeenCalledWith(300);
        expect(player.restorePosition).toHaveBeenCalledWith(snapshot);
        expect(player.banes.clearAll).toHaveBeenCalledWith();
        expect(scene.add.graphics).toHaveBeenNthCalledWith(1, { x: 10, y: 32 });
        expect(scene.add.graphics).toHaveBeenNthCalledWith(2, { x: 40, y: 62 });
    });

    it("never lowers current health", () => {
        const { spell, player } = setup(500, 200);
        spell.effect();
        expect(player.health.setValue).toHaveBeenCalledWith(500);
        expect(player.restorePosition).toHaveBeenCalled();
    });

    it.each([1, 2, 3] as const)("uses the L%s window without scaling resource costs", (level) => {
        const { spell, player } = setup();
        spell.level = level;
        spell.applyLevel();
        spell.effect();
        expect(player.history.sampleAt).toHaveBeenCalledWith([4000, 5000, 6000][level - 1]);
        expect(player.health.setValue).toHaveBeenCalledWith([300, 550, 800][level - 1]);
        expect(SPELL_DEFS.Rewind.cost).toEqual({ rage: 30, mana: 80, energy: 40 });
    });

    it("uses the same historical snapshot for health and position", () => {
        const { spell, player, snapshot } = setup();
        spell.effect();
        expect(player.history.sampleAt).toHaveBeenCalledExactlyOnceWith(4000);
        expect(player.health.setValue).toHaveBeenCalledWith(snapshot.health);
        expect(player.restorePosition).toHaveBeenCalledWith(snapshot);
    });

    it("keeps higher current health even with the L3 bonus", () => {
        const { spell, player } = setup(900, 200);
        spell.level = 3;
        spell.applyLevel();
        spell.effect();
        expect(player.health.setValue).toHaveBeenCalledWith(900);
    });

    it.each([1, 2, 3] as const)("adds the L%s combined-power buff for six seconds", (level) => {
        const { spell, player, timers } = setup();
        spell.level = level;
        spell.applyLevel();
        spell.effect();
        const bonus = [7.5, 11.25, 15][level - 1];
        expect(store.getState().game.stats.attack_power).toBeCloseTo(100 + bonus!);
        expect(store.getState().game.stats.magic_power).toBeCloseTo(50 + bonus!);
        expect(timers[0]!.config.delay).toBe(6000);
        timers[0]!.fire();
        expect(player.boons.contains(spell)).toBe(false);
        expect(store.getState().game.stats.attack_power).toBe(100);
        expect(store.getState().game.stats.magic_power).toBe(50);
    });

    it("uses both base power stats and never compounds on a recast", () => {
        const { spell, timers } = setup();
        spell.effect();
        spell.effect();
        expect(timers[0]!.remove).toHaveBeenCalledOnce();
        expect(timers[1]!.config.delay).toBe(6000);
        expect(store.getState().game.stats.attack_power).toBeCloseTo(107.5);
        expect(store.getState().game.stats.magic_power).toBeCloseTo(57.5);
        store.dispatch(setBaseStats({ attack_power: 0, magic_power: 200 }));
        spell.effect();
        expect(store.getState().game.stats.attack_power).toBe(10);
        expect(store.getState().game.stats.magic_power).toBe(210);
    });

    it("removes its buff and timer on repeated cleanup", () => {
        const { spell, player, timers } = setup();
        spell.effect();
        spell.cleanup();
        spell.cleanup();
        expect(timers[0]!.remove).toHaveBeenCalledOnce();
        expect(player.boons.contains(spell)).toBe(false);
        expect(player.boons.timers[spell.name]).toBeUndefined();
        expect(store.getState().game.stats.attack_power).toBe(100);
        expect(store.getState().game.stats.magic_power).toBe(50);
    });

    it("keeps a lighter red tint until the damage buff expires", () => {
        const { spell, player, timers, tintTimers } = setup();
        spell.effect();
        expect(player.hero.setTint).toHaveBeenCalledWith(0xff7777);
        expect(player.hero.clearTint).not.toHaveBeenCalled();
        expect(tintTimers[0]!.config.delay).toBe(6001);
        timers[0]!.fire();
        tintTimers[0]!.fire();
        expect(player.hero.clearTint).toHaveBeenCalledOnce();
        expect(player.hero.tintTopLeft).toBe(0xffffff);
    });

    it("refreshes tint on recast and rejects an old clear callback while active", () => {
        const { spell, player, timers, tintTimers } = setup();
        spell.effect();
        spell.effect();
        expect(tintTimers[0]!.remove).toHaveBeenCalledOnce();
        tintTimers[0]!.fire();
        expect(player.hero.clearTint).not.toHaveBeenCalled();
        timers[1]!.fire();
        tintTimers[1]!.fire();
        expect(player.hero.clearTint).toHaveBeenCalledOnce();
    });

    it("refreshes the tint clock alongside a shared boon refresh", () => {
        const { spell, player, timers, tintTimers } = setup();
        spell.effect();
        player.boons.refreshActive();
        expect(timers[0]!.reset).toHaveBeenCalledOnce();
        expect(tintTimers[0]!.reset).toHaveBeenCalledWith(expect.objectContaining({ delay: 6001 }));
    });

    it("clears its tint and timer idempotently on cleanup", () => {
        const { spell, player, tintTimers } = setup();
        spell.effect();
        spell.cleanup();
        spell.cleanup();
        expect(tintTimers[0]!.remove).toHaveBeenCalledOnce();
        expect(player.hero.clearTint).toHaveBeenCalledOnce();
    });

    it("preserves a later effect's tint on expiry and cleanup", () => {
        const { spell, player, timers, tintTimers } = setup();
        spell.effect();
        player.hero.setTint(0xff3333);
        timers[0]!.fire();
        tintTimers[0]!.fire();
        spell.cleanup();
        expect(player.hero.clearTint).not.toHaveBeenCalled();
        expect(player.hero.tintTopLeft).toBe(0xff3333);
    });

    it("does nothing if no snapshot is available", () => {
        const { spell, player, graphics } = setup();
        player.history.sampleAt.mockReturnValue(undefined!);
        spell.effect();
        expect(player.health.setValue).not.toHaveBeenCalled();
        expect(player.banes.clearAll).not.toHaveBeenCalled();
        expect(player.restorePosition).not.toHaveBeenCalled();
        expect(graphics).toHaveLength(0);
    });

    it("does not restore a dead player", () => {
        const { spell, player } = setup();
        player.alive = false;
        spell.effect();
        expect(player.history.sampleAt).not.toHaveBeenCalled();
    });

    it("releases live VFX idempotently and drops completed VFX", () => {
        const { spell, graphics, tweens } = setup();
        spell.effect();
        tweens[0]!.onComplete();
        spell.cleanup();
        spell.cleanup();
        expect(graphics[0]!.destroy).toHaveBeenCalledOnce();
        expect(graphics[1]!.destroy).toHaveBeenCalledOnce();
        expect(tweens[1]!.remove).toHaveBeenCalledOnce();
    });

    it("uses the time school, approved resource policy, and proposed recipe", () => {
        expect(SPELL_DEFS.Rewind.school).toBe("time");
        expect(spellCooldown(SPELL_DEFS.Rewind, "mana")).toBe(30);
        expect(spellCooldown(SPELL_DEFS.Rewind, "rage")).toBe(30);
        expect(spellCooldown(SPELL_DEFS.Rewind, "energy")).toBe(0);
        expect(SPELL_RECIPES.Rewind).toEqual({
            materials: { cloth: 8, ichor: 6, "rune-shard": 2 },
            coins: 80,
            special: "void-pearl",
        });
        expect(canLearn("Mage", null, "Rewind")).toBe(false);
        expect(canLearn("Mage", { class: "wizard", second: "Mage" }, "Rewind")).toBe(true);
        expect(canLearn("Mage", { class: "elementalist", second: "Cleric" }, "Rewind")).toBe(false);
    });
});
