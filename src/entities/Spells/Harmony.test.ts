import { Events } from "phaser";
import { afterEach, describe, expect, it, vi } from "vitest";
import Harmony from "./Harmony";
import Boons from "@entities/UI/Boons";
import { PLAYER_DAMAGE_DEALT } from "@entities/Enemy/events";
import type { DamageSourceKind } from "@entities/Enemy/events";
import type { StatusEffect } from "@entities/UI/StatusEffects";
import { SPELL_DEFS, SPELL_RECIPES } from "@/types/game";
import type { SpellLevel, SpellOptions } from "@/types/game";
import { canLearn } from "@/lib/classKits";
import { spellPreview } from "@/lib/spellValues";
import store from "@store";
import { gameReducer, readScroll, tradeScroll, craftSpell } from "@store/gameReducer";
import type { ComponentStack } from "@/types/game";

vi.mock("./Spell", () => ({
    default: class {
        constructor(config: Record<string, unknown>) {
            Object.assign(this, config);
        }
        cleanup(): void {}
    },
}));

interface DrawnPixel {
    colour: number;
    width: number;
    height: number;
}

interface TimerConfig {
    delay: number;
    callback: (...args: unknown[]) => void;
    callbackScope?: unknown;
    args?: unknown[];
}
function setup(level: SpellLevel = 1) {
    const timers: { remove: ReturnType<typeof vi.fn>; fire(): void; delay: number }[] = [];
    const events = new Events.EventEmitter();
    const graphics = () => {
        let colour = 0;
        const pixels: DrawnPixel[] = [];
        return {
            pixels,
            clear: vi.fn(() => {
                pixels.length = 0;
            }),
            fillStyle: vi.fn((value: number) => {
                colour = value;
            }),
            fillRect: vi.fn((_x: number, _y: number, width: number, height: number) => {
                pixels.push({ colour, width, height });
            }),
            setDepth: vi.fn().mockReturnThis(),
            destroy: vi.fn(),
        };
    };
    const scene = {
        events,
        add: { graphics: vi.fn(graphics) },
        time: {
            addEvent: vi.fn((config: TimerConfig) => {
                const timer = {
                    delay: config.delay,
                    remove: vi.fn(),
                    fire: () => config.callback.apply(config.callbackScope, config.args ?? []),
                };
                timers.push(timer);
                return timer;
            }),
        },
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
    let hp = 100;
    const health = {
        getValue: () => hp,
        adjustValue: vi.fn((amount: number) => {
            hp = Math.min(200, hp + amount);
        }),
    };
    const player = {
        boons,
        health,
        x: 10,
        y: 20,
        centre: () => ({ x: 10, y: 40 }),
        add: vi.fn(),
        addAt: vi.fn(),
    };
    const spell = new Harmony({ level } as SpellOptions);
    Object.assign(spell, { scene, player });
    const emit = (amount: number, kind: DamageSourceKind = "weapon", power = amount) =>
        events.emit(PLAYER_DAMAGE_DEALT, {
            target: {},
            amount,
            power,
            type: "physical",
            crit: false,
            source: { kind },
        });
    return {
        spell,
        scene,
        timers,
        children,
        boons,
        health,
        emit,
        setHp: (value: number) => {
            hp = value;
        },
    };
}

afterEach(() => vi.restoreAllMocks());

describe("Harmony", () => {
    it.each(["weapon", "spell", "dot", "minion"] as const)(
        "heals actual %s damage once only while the boon is present",
        (kind) => {
            const { spell, health, boons, emit } = setup();
            emit(50, kind);
            expect(health.adjustValue).not.toHaveBeenCalled();
            spell.effect();
            emit(50, kind, 1000);
            expect(health.adjustValue).toHaveBeenCalledExactlyOnceWith(10, "heal", false);
            boons.removeEffect(spell);
            emit(50, kind);
            expect(health.adjustValue).toHaveBeenCalledTimes(1);
        }
    );

    it.each([
        [1, 0.2],
        [2, 0.27],
        [3, 0.36],
    ] as const)(
        "scales L%s lifesteal consistently with the preview and keeps duration and costs fixed",
        (level, share) => {
            const { spell, health, emit } = setup(level);
            spell.applyLevel();
            spell.applyLevel();
            expect(spell.lifesteal).toBeCloseTo(share);
            expect(spell.duration).toBe(10);
            expect(spell.cost).toEqual({ rage: 0, mana: 0, energy: 35 });
            expect(spell.energyCooldown).toBe(0);
            expect(spell.cooldown).toBe(24);
            spell.effect();
            emit(100);
            expect(health.adjustValue.mock.calls[0]![0]).toBeCloseTo(share * 100);
            const rows = spellPreview("Harmony", level, store.getState().game.stats).rows;
            expect(rows.find(({ label }) => label === "Life steal")?.value).toBeCloseTo(
                share * 100
            );
        }
    );

    it("does not heal absorbed hits, invalid damage, or a dead player", () => {
        const { spell, health, emit, setHp } = setup();
        spell.effect();
        emit(0, "spell", 500);
        emit(-1);
        emit(NaN);
        expect(health.adjustValue).not.toHaveBeenCalled();
        setHp(0);
        emit(100);
        expect(health.adjustValue).not.toHaveBeenCalled();
    });

    it("refreshes without stacking; retired timers cannot end the new cast", () => {
        const { spell, scene, timers, children, health, emit } = setup();
        spell.effect();
        const firstAura = scene.add.graphics.mock.results[0]!.value;
        const previous = [...timers];
        spell.effect();
        expect(children.size).toBe(1);
        expect(scene.events.listenerCount(PLAYER_DAMAGE_DEALT)).toBe(1);
        previous.forEach((timer) => expect(timer.remove).toHaveBeenCalledOnce());
        expect(firstAura.destroy).toHaveBeenCalledOnce();
        expect(scene.add.graphics.mock.results[1]!.value.destroy).toHaveBeenCalledOnce();
        previous[1]!.fire();
        emit(50);
        expect(health.adjustValue).toHaveBeenCalledExactlyOnceWith(10, "heal", false);
        expect(children.has(spell)).toBe(true);
    });

    it.each(["expiry", "death", "cleanup"] as const)(
        "releases all owned listeners, timers, boon and VFX on %s",
        (reason) => {
            const { spell, scene, timers, children, emit, health } = setup();
            spell.effect();
            const aura = scene.add.graphics.mock.results[0]!.value;
            if (reason === "expiry") timers[1]!.fire();
            if (reason === "death") scene.events.emit("player:dead");
            if (reason === "cleanup") spell.cleanup();
            spell.cleanup();
            spell.cleanup();
            expect(scene.events.listenerCount(PLAYER_DAMAGE_DEALT)).toBe(0);
            expect(scene.events.listenerCount("player:dead")).toBe(0);
            expect(scene.events.listenerCount("update")).toBe(0);
            expect(children.has(spell)).toBe(false);
            expect(Object.keys(spell.player.boons.timers)).toEqual([]);
            timers.forEach((timer) => expect(timer.remove).toHaveBeenCalledOnce());
            expect(aura.destroy).toHaveBeenCalledOnce();
            expect(scene.add.graphics.mock.results[1]!.value.destroy).toHaveBeenCalledOnce();
            emit(50);
            expect(health.adjustValue).not.toHaveBeenCalled();
        }
    );

    it("keeps cleanup safe after Phaser clears the scene and does not remove another boon", () => {
        const { spell, scene, boons, children } = setup();
        const other = { name: "other", duration: 15, value: {} } as StatusEffect;
        boons.addEffect(other);
        spell.effect();
        spell.cleanup();
        Object.assign(spell, { scene: undefined });
        expect(() => spell.cleanup()).not.toThrow();
        expect(children.has(other)).toBe(true);
        expect(boons.timers.other).toBeDefined();
        expect(scene.events.listenerCount(PLAYER_DAMAGE_DEALT)).toBe(0);
    });

    it("is a self-targeted ki spell learnable by Monk only, with the approved recipe", () => {
        expect(SPELL_DEFS.Harmony.targetKind).toBe("self");
        expect(SPELL_DEFS.Harmony.school).toBe("ki");
        expect(canLearn("Cleric", { class: "monk", second: "Occultist" }, "Harmony")).toBe(true);
        expect(canLearn("Cleric", null, "Harmony")).toBe(false);
        expect(canLearn("Occultist", null, "Harmony")).toBe(false);
        expect(canLearn("Mage", { class: "wizard", second: "Mage" }, "Harmony")).toBe(false);
        expect(SPELL_RECIPES.Harmony).toEqual({
            materials: { cloth: 8, bone: 6, "bandit-sash": 2 },
            coins: 70,
            special: "void-pearl",
        });
    });
    it("animates paired motes, refreshes a single update listener, and stops when removed", () => {
        const { spell, scene, boons } = setup();
        spell.effect();
        spell.effect();
        expect(scene.events.listenerCount("update")).toBe(1);
        const aura = scene.add.graphics.mock.results[2]!.value;
        const before = [...aura.fillRect.mock.calls];
        aura.fillRect.mockClear();
        scene.events.emit("update", 100, 100);
        expect(aura.fillRect.mock.calls).not.toEqual(before);
        boons.removeEffect(spell);
        scene.events.emit("update", 200, 100);
        expect(aura.destroy).toHaveBeenCalledOnce();
        expect(scene.events.listenerCount("update")).toBe(0);
        expect(scene.events.listenerCount(PLAYER_DAMAGE_DEALT)).toBe(0);
    });

    it("draws each mote behind the hero at the top and in front at the bottom", () => {
        const { spell, scene } = setup();
        spell.effect();
        const front = scene.add.graphics.mock.results[0]!.value;
        const rear = scene.add.graphics.mock.results[1]!.value;
        expect(spell.player.addAt).toHaveBeenCalledWith(rear, 0);
        expect(spell.player.add).toHaveBeenCalledWith(front);
        const hasCore = (graphics: { pixels: DrawnPixel[] }, colour: number) =>
            graphics.pixels.some((pixel) => pixel.colour === colour && pixel.width > 1);
        // Gold at the top, violet at the bottom; then half a revolution later.
        Object.assign(spell, { orbitPhase: -Math.PI / 2 });
        scene.events.emit("update", 0, 0);
        expect(hasCore(rear, 0xfffbea)).toBe(true);
        expect(hasCore(front, 0xfffbea)).toBe(false);
        expect(hasCore(front, 0xfff3ff)).toBe(true);
        expect(hasCore(rear, 0xfff3ff)).toBe(false);
        Object.assign(spell, { orbitPhase: Math.PI / 2 });
        scene.events.emit("update", 0, 0);
        expect(hasCore(front, 0xfffbea)).toBe(true);
        expect(hasCore(rear, 0xfffbea)).toBe(false);
        expect(hasCore(rear, 0xfff3ff)).toBe(true);
        expect(hasCore(front, 0xfff3ff)).toBe(false);
    });

    it("gates Harmony learning, trade and craft through existing school/ascension rules", () => {
        const recipe = SPELL_RECIPES.Harmony;
        const state = {
            ...gameReducer(undefined, { type: "@@INIT" }),
            character: "Cleric" as const,
            currentArea: "town",
            scrolls: { Harmony: { 1: 1 } },
            spellRecipes: ["Harmony" as const],
            components: Object.entries(recipe.materials).map(([type, quantity]) => ({
                id: type,
                type,
                quantity,
            })) as ComponentStack[],
            specials: { "void-pearl": 1 },
            coins: 70,
        };
        expect(gameReducer(state, readScroll("Harmony", 1))).toEqual(state);
        expect(gameReducer(state, tradeScroll("Harmony", 1))).toEqual(state);
        expect(gameReducer(state, craftSpell("Harmony"))).toEqual(state);
        const monk = { ...state, ascension: { class: "monk", second: "Occultist" } as const };
        expect(gameReducer(monk, readScroll("Harmony", 1)).learnedSpells.Harmony).toBe(1);
        expect(
            gameReducer({ ...monk, spellRecipes: [] }, tradeScroll("Harmony", 1)).spellRecipes
        ).toContain("Harmony");
        const crafted = gameReducer(monk, craftSpell("Harmony"));
        expect(crafted.scrolls.Harmony).toEqual({ 1: 2 });
        expect(crafted.coins).toBe(0);
        expect(crafted.components).toEqual([]);
        expect(crafted.specials).toEqual({});
    });
});
