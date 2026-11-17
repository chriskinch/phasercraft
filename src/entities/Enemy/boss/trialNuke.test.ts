import { describe, it, expect, vi } from "vitest";
import { Events } from "phaser";
import Enemy from "@entities/Enemy/Enemy";
import { NUKE_ATTACK_TYPE, attachTrialNuke } from "./trialNuke";

vi.mock("@services/sfx", () => ({ playSfx: vi.fn() }));

// Constructor-free boss on the real Enemy prototype in a fake scene: a real
// emitter for scene.events, and a scene.time whose looped charge timer the
// test fires by hand and whose elapsed time it sets.

const nuke = { charge_ms: 10000, warning_ms: 2000, radius: 100, damage: 15 };

interface TimerConfig {
    delay: number;
    loop: boolean;
    callback: () => void;
}

const part = () => {
    const p = {
        scene: {} as object | undefined,
        setDisplaySize: vi.fn().mockReturnThis(),
        setTint: vi.fn().mockReturnThis(),
        setAlpha: vi.fn().mockReturnThis(),
        setOrigin: vi.fn().mockReturnThis(),
        setScale: vi.fn().mockReturnThis(),
        setDepth: vi.fn().mockReturnThis(),
        setFillStyle: vi.fn().mockReturnThis(),
        destroy: vi.fn(() => {
            p.scene = undefined;
        }),
    };
    return p;
};

function makeWorld() {
    const events = new Events.EventEmitter();
    let elapsed = 0;
    const timer = { remove: vi.fn(), getElapsed: vi.fn(() => elapsed) };
    const timers: TimerConfig[] = [];
    const parts: ReturnType<typeof part>[] = [];
    const make = () => {
        const p = part();
        parts.push(p);
        return p;
    };
    const tween = { remove: vi.fn() };
    const graphics = {
        fillStyle: vi.fn().mockReturnThis(),
        fillCircle: vi.fn().mockReturnThis(),
        lineStyle: vi.fn().mockReturnThis(),
        strokeCircle: vi.fn().mockReturnThis(),
        generateTexture: vi.fn().mockReturnThis(),
        destroy: vi.fn(),
    };
    const player = { alive: true, x: 0, y: 0 };
    const scene = {
        events,
        player,
        textures: { exists: vi.fn(() => false) },
        make: { graphics: vi.fn(() => graphics) },
        add: { image: vi.fn(make), rectangle: vi.fn(make) },
        tweens: { add: vi.fn(() => tween) },
        time: {
            addEvent: vi.fn((config: TimerConfig) => {
                timers.push(config);
                return timer;
            }),
        },
    };
    const boss = Object.create(Enemy.prototype) as Enemy;
    Object.assign(boss, {
        scene,
        alive: true,
        x: 0,
        y: 0,
        scaleX: 2,
        stats: { damage: 40 },
        addAt: vi.fn(),
        add: vi.fn(),
    });
    const attacks: unknown[][] = [];
    events.on("enemy:attack", (...args: unknown[]) => attacks.push(args));
    return {
        boss,
        scene,
        player,
        timer,
        timers,
        parts,
        attacks,
        tween,
        fire: () => timers[0]!.callback(),
        setElapsed: (ms: number) => {
            elapsed = ms;
        },
    };
}

describe("trial boss nuke", () => {
    it("charges on a looped scene.time event of charge_ms", () => {
        const { boss, timers } = makeWorld();
        attachTrialNuke(boss, nuke);

        expect(timers).toHaveLength(1);
        expect(timers[0]).toMatchObject({ delay: 10000, loop: true });
    });

    it("blasts a player inside the radius through enemy:attack", () => {
        const { boss, player, attacks, fire } = makeWorld();
        attachTrialNuke(boss, nuke);
        player.x = 60;
        player.y = 80;

        fire();

        expect(attacks).toEqual([[600, NUKE_ATTACK_TYPE, boss]]);
    });

    it("misses a player who has left the radius", () => {
        const { boss, player, attacks, fire } = makeWorld();
        attachTrialNuke(boss, nuke);
        player.x = 150;

        fire();

        expect(attacks).toEqual([]);
    });

    it("does not blast a dead player", () => {
        const { boss, player, attacks, fire } = makeWorld();
        attachTrialNuke(boss, nuke);
        player.alive = false;

        fire();

        expect(attacks).toEqual([]);
    });

    it("stops, without blasting, once the boss is dead", () => {
        const { boss, attacks, timer, fire } = makeWorld();
        attachTrialNuke(boss, nuke);
        boss.alive = false;

        fire();

        expect(attacks).toEqual([]);
        expect(timer.remove).toHaveBeenCalledTimes(1);
    });

    it("telegraphs the charge: the bar and fill grow, then the warning turns red", () => {
        const { boss, parts, setElapsed } = makeWorld();
        const handle = attachTrialNuke(boss, nuke);
        // Parts in creation order: ring, fill, bar back, bar.
        const [ring, fill, , bar] = parts;

        setElapsed(5000);
        handle.update();
        expect(bar!.setScale).toHaveBeenLastCalledWith(0.5, 1);
        // 50 px radius in world px, halved by the boss's 2× scale.
        expect(fill!.setDisplaySize).toHaveBeenLastCalledWith(50, 50);
        const calm = ring!.setTint.mock.lastCall?.[0];

        setElapsed(9000);
        handle.update();
        expect(ring!.setTint.mock.lastCall?.[0]).not.toBe(calm);
    });

    it("cleanup removes the timer and telegraph, once (idempotent)", () => {
        const { boss, timer, parts, attacks, fire } = makeWorld();
        const handle = attachTrialNuke(boss, nuke);

        handle.cleanup();
        handle.cleanup();
        fire();

        expect(timer.remove).toHaveBeenCalledTimes(1);
        parts.forEach((p) => expect(p.destroy).toHaveBeenCalledTimes(1));
        expect(attacks).toEqual([]);
    });

    it("cleanup mid-blast removes the blast tween and image", () => {
        const { boss, tween, parts, fire } = makeWorld();
        const handle = attachTrialNuke(boss, nuke);
        fire();
        const blast = parts[parts.length - 1];

        handle.cleanup();

        expect(tween.remove).toHaveBeenCalled();
        expect(blast!.destroy).toHaveBeenCalled();
    });
});
