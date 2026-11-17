import { Events } from "phaser";
import { afterEach, describe, expect, it, vi } from "vitest";
import GraniteSigil from "./GraniteSigil";
import Boon from "./Boon";
import Boons from "@entities/UI/Boons";
import PlayerBanes from "@entities/UI/PlayerBanes";
import store from "@store";
import { setBaseStats } from "@store/gameReducer";
import type { StatusEffect } from "@entities/UI/StatusEffects";
import type { SpellLevel } from "@/types/game";

interface TimerConfig {
    delay: number;
    callback: (...args: unknown[]) => void;
    callbackScope?: unknown;
    args?: unknown[];
}

function makeSigil(level: SpellLevel = 1) {
    const timers: { config: TimerConfig; remove: ReturnType<typeof vi.fn>; fire(): void }[] = [];
    const time = {
        now: 0,
        addEvent: vi.fn((config: TimerConfig) => {
            const timer = {
                config,
                remove: vi.fn(),
                fire: () => config.callback.apply(config.callbackScope, config.args ?? []),
            };
            timers.push(timer);
            return timer;
        }),
    };
    const graphics = () => ({
        setDepth: vi.fn().mockReturnThis(),
        lineStyle: vi.fn().mockReturnThis(),
        strokeCircle: vi.fn().mockReturnThis(),
        lineBetween: vi.fn().mockReturnThis(),
        destroy: vi.fn(),
    });
    const scene = {
        time,
        events: new Events.EventEmitter(),
        add: { graphics: vi.fn(() => graphics()) },
    };
    const children = new Set<StatusEffect>();
    const boons = Object.create(Boons.prototype) as Boons;
    Object.assign(boons, {
        scene,
        timers: {},
        add: (effect: StatusEffect) => children.add(effect),
        remove: (effect: StatusEffect) => children.delete(effect),
        contains: (effect: StatusEffect) => children.has(effect),
        getChildren: () => [...children],
    });
    const banes = Object.create(PlayerBanes.prototype) as PlayerBanes;
    Object.assign(banes, {
        scene,
        timers: {},
        effects: new Map(),
        entity: { stats: { speed: 100 }, refreshSpeed: vi.fn() },
    });
    const spell = Object.create(GraniteSigil.prototype) as GraniteSigil;
    Object.assign(spell, {
        name: "granitesigil",
        spellType: "GraniteSigil",
        level,
        scene,
        player: {
            boons,
            banes,
            x: 20,
            y: 20,
            centre: () => ({ x: 20, y: 40 }),
            add: vi.fn(),
        },
    });
    spell.applyLevel();
    store.dispatch(setBaseStats({ defence: 20, speed: 100 }));
    return { spell, scene, timers, boons, banes, children };
}

const speed = (banes: PlayerBanes) => banes.modify({ speed: 100 }).speed;
afterEach(() => vi.restoreAllMocks());

describe("Granite Sigil", () => {
    it.each([
        [1, 500, 8],
        [2, 675, 10],
        [3, 900, 12],
    ] as const)(
        "scales L%s defence and duration, keeping the slow at 15%%",
        (level, defence, duration) => {
            const { spell, banes, timers } = makeSigil(level);
            spell.effect();
            expect(spell.value).toEqual({ defence });
            expect(spell.duration).toBe(duration);
            expect(store.getState().game.stats.defence).toBe(20 + defence);
            expect(speed(banes)).toBe(85);
            expect(store.getState().game.playerBanes.map(({ kind }) => kind)).toEqual(["slow"]);
            expect(timers.map(({ config }) => config.delay)).toEqual(
                Array(3).fill(duration * 1000)
            );
        }
    );

    it("refreshes a recast without stacking either effect or leaving old timers and VFX", () => {
        const { spell, scene, timers, children, banes } = makeSigil();
        spell.effect();
        const firstRune = scene.add.graphics.mock.results[0]!.value;
        const previous = [...timers];
        spell.effect();
        expect(children.size).toBe(1);
        expect(store.getState().game.stats.defence).toBe(520);
        expect(speed(banes)).toBe(85);
        previous.forEach((timer) => expect(timer.remove).toHaveBeenCalledOnce());
        expect(firstRune.destroy).toHaveBeenCalledOnce();
        expect(scene.events.listenerCount("player:dead")).toBe(1);
        expect(scene.events.listenerCount("player:damaged")).toBe(1);
        // A retired cast's callback must not end its replacement.
        previous[2]!.fire();
        expect(children.has(spell)).toBe(true);
        expect(speed(banes)).toBe(85);
        const newRune = scene.add.graphics.mock.results[1]!.value;
        spell.endSigil();
        expect(newRune.destroy).toHaveBeenCalledOnce();
        expect(scene.events.listenerCount("player:damaged")).toBe(0);
    });

    it("cleanses the slow while defence persists, without re-applying it before expiry", () => {
        const { spell, banes, boons, timers, scene } = makeSigil();
        spell.effect();
        banes.expire("slow");
        expect(banes.has("slow")).toBe(false);
        expect(speed(banes)).toBe(100);
        expect(boons.contains(spell)).toBe(true);
        expect(store.getState().game.stats.defence).toBe(520);
        scene.events.emit("player:damaged", { damage: 1 });
        expect(store.getState().game.stats.defence).toBe(525);
        // A live level change changes the spell's values, without adding a bane.
        spell.level = 3;
        spell.applyLevel();
        expect(spell.value.defence).toBe(905);
        expect(banes.has("slow")).toBe(false);
        timers[2]!.fire();
        expect(boons.contains(spell)).toBe(false);
        expect(store.getState().game.stats.defence).toBe(20);
        // A new cast intentionally applies the slow again.
        spell.effect();
        expect(speed(banes)).toBe(85);
    });

    it.each([false, true])(
        "preserves an unrelated hostile slow on removal (arrives after: %s)",
        (after) => {
            const { spell, banes } = makeSigil();
            const hostile = () =>
                banes.apply({ kind: "slow", durationMs: 20000, stats: { speed: -50 } });
            if (!after) hostile();
            spell.effect();
            if (after) hostile();
            expect(speed(banes)).toBe(50);
            spell.endSigil();
            expect(banes.has("slow")).toBe(true);
            expect(speed(banes)).toBe(50);
        }
    );

    it("falls back to the self-slow when a stronger hostile source expires first", () => {
        const { spell, banes, timers } = makeSigil();
        spell.effect();
        banes.apply({ kind: "slow", durationMs: 1000, stats: { speed: -50 } });
        expect(speed(banes)).toBe(50);
        timers[3]!.fire();
        expect(speed(banes)).toBe(85);
        timers[2]!.fire();
        expect(speed(banes)).toBe(100);
    });

    it("ends defence and its slow on death, retaining other boons and their timers", () => {
        const { spell, boons, scene, timers, children, banes } = makeSigil();
        const other = {
            name: "other",
            duration: 30,
            value: { defence: 7 },
        } as unknown as StatusEffect;
        boons.addEffect(other);
        const otherTimer = boons.timers.other;
        spell.effect();
        scene.events.emit("player:dead");
        expect([...children]).toEqual([other]);
        expect(boons.timers.other).toBe(otherTimer);
        expect(timers[0]!.remove).not.toHaveBeenCalled();
        expect(store.getState().game.stats.defence).toBe(27);
        expect(banes.has("slow")).toBe(false);
        expect(scene.events.listenerCount("player:dead")).toBe(0);
        expect(scene.events.listenerCount("player:damaged")).toBe(0);
    });

    it("cleanup releases its timers, graphics and listener exactly once, even after scene destruction", () => {
        vi.spyOn(Boon.prototype, "cleanup").mockImplementation(() => {});
        const { spell, scene, timers, banes, boons } = makeSigil();
        spell.effect();
        const rune = scene.add.graphics.mock.results[0]!.value;
        spell.cleanup();
        Object.assign(spell, { scene: undefined });
        spell.cleanup();
        timers.forEach((timer) => expect(timer.remove).toHaveBeenCalledOnce());
        expect(rune.destroy).toHaveBeenCalledOnce();
        expect(scene.events.listenerCount("player:dead")).toBe(0);
        expect(scene.events.listenerCount("player:damaged")).toBe(0);
        expect(banes.has("slow")).toBe(false);
        expect(boons.contains(spell)).toBe(false);
    });

    it("keeps the rune visible for the full duration and destroys it on expiry", () => {
        const { spell, scene, timers } = makeSigil();
        spell.effect();
        const rune = scene.add.graphics.mock.results[0]!.value;
        expect(scene.add.graphics).toHaveBeenCalledWith({ x: 0, y: 20 });
        expect(spell.player.add).toHaveBeenCalledWith(rune);
        expect(rune.destroy).not.toHaveBeenCalled();
        timers[2]!.fire();
        expect(rune.destroy).toHaveBeenCalledOnce();
    });

    it("adds one percent of the cast's starting defence bonus per hit until expiry", () => {
        const { spell, scene, timers } = makeSigil(2);
        spell.effect();
        expect(store.getState().game.stats.defence).toBe(695);

        scene.events.emit("player:damaged", { damage: 1 });
        scene.events.emit("player:damaged", { damage: 1 });
        expect(spell.value.defence).toBe(688.5);
        expect(store.getState().game.stats.defence).toBe(708.5);

        timers[2]!.fire();
        expect(scene.events.listenerCount("player:damaged")).toBe(0);
        scene.events.emit("player:damaged", { damage: 1 });
        expect(store.getState().game.stats.defence).toBe(20);
    });
});
