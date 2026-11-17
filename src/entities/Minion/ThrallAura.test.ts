import { describe, expect, it, vi } from "vitest";
import { Events, GameObjects, Scenes } from "phaser";
import ThrallAura, { THRALL_TINT, thrallDefinition } from "./ThrallAura";
import type Minion from "./Minion";
import type Enemy from "@entities/Enemy/Enemy";
import Banes from "@entities/UI/Banes";

type Callback = () => void;

function make(enemies: { x: number; y: number; alive?: boolean }[] = []) {
    const events = new Events.EventEmitter();
    const timer = { remove: vi.fn() };
    let tick: Callback = () => {};
    const members = enemies.map((e) => ({
        alive: true,
        banes: { addEffect: vi.fn() },
        ...e,
    }));
    const scene = {
        events,
        enemies: { getChildren: () => members },
        time: {
            addEvent: vi.fn((config: { callback: Callback; callbackScope: object }) => {
                tick = () => config.callback.call(config.callbackScope);
                return timer;
            }),
        },
        sys: { queueDepthSort: vi.fn() },
    };
    const minion = new Events.EventEmitter();
    Object.assign(minion, {
        scene,
        x: 100,
        y: 100,
        alive: true,
        monster: { setTint: vi.fn() },
    });
    const entity = minion as unknown as Minion;
    const aura = new ThrallAura(entity);
    return { aura, minion: entity, scene, events, timer, members, tick: () => tick() };
}

describe("thrallDefinition", () => {
    it("is a 120 s undead skeleton at the enemy skeleton's size, snapshotted from the player", () => {
        const stats = { magic_power: 100, health_max: 1000, attack_speed: 1.5, speed: 100 };
        const definition = thrallDefinition(stats, 1.35, 1.8);
        stats.magic_power = 1;
        expect(definition).toMatchObject({
            source: "RaiseThrall",
            key: "skeleton",
            cap: 1,
            duration: 120,
            combat_type: "melee",
            tags: ["undead"],
            stats: { attack_speed: 1.5, speed: 100, range: 40 },
        });
        expect(definition.stats.attack_power).toBeCloseTo(81);
        expect(definition.stats.health_max).toBeCloseTo(3600);
        expect(definition.sprite_scale).toBeUndefined();
        expect(definition.mode).toBeUndefined();
    });

    it.each([0, 60, 160])("matches the player's %i movement speed", (speed) => {
        expect(thrallDefinition({ speed }, 1, 1).stats.speed).toBe(speed);
    });

    it("uses the player's fallback speed when speed is absent", () => {
        expect(thrallDefinition({}, 1, 1).stats.speed).toBe(60);
    });
});

describe("ThrallAura", () => {
    it("tints the thrall and pulses every second", () => {
        const { minion, scene } = make();
        expect(minion.monster.setTint).toHaveBeenCalledWith(THRALL_TINT);
        expect(scene.time.addEvent).toHaveBeenCalledWith(
            expect.objectContaining({ delay: 1000, loop: true })
        );
    });

    it("applies slow and weaken to enemies in range only", () => {
        const { tick, members } = make([
            { x: 140, y: 100 },
            { x: 400, y: 100 },
            { x: 110, y: 100, alive: false },
        ]);
        tick();
        const [near, far, dead] = members;
        expect(near!.banes.addEffect).toHaveBeenCalledTimes(2);
        const applied = near!.banes.addEffect.mock.calls.map(
            ([bane]) => bane as { name: string; kind: string; cc?: string; duration: number }
        );
        expect(applied).toEqual(
            expect.arrayContaining([
                expect.objectContaining({ kind: "slow", cc: "slow", duration: 3 }),
                expect.objectContaining({ kind: "weaken", duration: 3 }),
            ])
        );
        expect(far!.banes.addEffect).not.toHaveBeenCalled();
        expect(dead!.banes.addEffect).not.toHaveBeenCalled();
    });

    it("slows 15% and weakens 10%, and a later pulse only refreshes (no stacking)", () => {
        const { aura } = make();
        const entity = { stats: {}, base_stats: { speed: 100, damage: 50 }, cc_duration_mult: 1 };
        const timers: { remove: ReturnType<typeof vi.fn> }[] = [];
        const scene = {
            time: {
                addEvent: vi.fn(() => {
                    const t = { remove: vi.fn() };
                    timers.push(t);
                    return t;
                }),
            },
            sys: { queueDepthSort: vi.fn() },
        };
        const banes = new Banes(scene as never, entity as unknown as Enemy);
        banes.addEffect(aura.slow);
        banes.addEffect(aura.weaken);
        expect(entity.stats).toMatchObject({ speed: 85, damage: 45 });
        expect(banes.hasSlow()).toBe(true);
        expect(banes.hasKind("weaken")).toBe(true);
        banes.addEffect(aura.slow);
        banes.addEffect(aura.weaken);
        expect(entity.stats).toMatchObject({ speed: 85, damage: 45 });
        expect(banes.getLength()).toBe(2);
        // The first slow's expiry timer was replaced, not left running.
        expect(timers[0]!.remove).toHaveBeenCalledOnce();
    });

    it("stops pulsing once the thrall is dead", () => {
        const { tick, minion, members } = make([{ x: 100, y: 100 }]);
        (minion as { alive: boolean }).alive = false;
        tick();
        expect(members[0]!.banes.addEffect).not.toHaveBeenCalled();
    });

    it.each(["minion:dead", GameObjects.Events.DESTROY, Scenes.Events.SHUTDOWN])(
        "cleanup on %s releases the timer and listeners, idempotently",
        (event) => {
            const { aura, minion, events, timer, tick, members } = make([{ x: 100, y: 100 }]);
            (event === Scenes.Events.SHUTDOWN ? events : minion).emit(event);
            expect(timer.remove).toHaveBeenCalledOnce();
            expect(minion.listenerCount("minion:dead")).toBe(0);
            expect(minion.listenerCount(GameObjects.Events.DESTROY)).toBe(0);
            expect(events.listenerCount(Scenes.Events.SHUTDOWN)).toBe(0);
            aura.cleanup();
            expect(timer.remove).toHaveBeenCalledOnce();
            tick();
            expect(members[0]!.banes.addEffect).not.toHaveBeenCalled();
        }
    );
});
