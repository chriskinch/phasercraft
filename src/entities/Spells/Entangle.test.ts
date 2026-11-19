import { describe, expect, it, vi } from "vitest";
import Entangle from "./Entangle";
import { releaseRoot, rootEnemy } from "@entities/Enemy/roots";
import Enemy from "@entities/Enemy/Enemy";
import { attachEffects } from "@entities/Effects/testEffects";
import type { SpellLevel, SpellOptions } from "@/types/game";

// Magic power 100: hit = 10 + 0.2 * 100 = 30; heal per root per tick = 3 + 0.13 * 100 = 16.
vi.mock("@store", () => ({
    default: { getState: () => ({ game: { stats: { magic_power: 100 } } }), dispatch: vi.fn() },
}));
vi.mock("./Spell", () => ({
    default: class {
        level = 1;
        scene!: unknown;
        constructor(config: Record<string, unknown>) {
            Object.assign(this, config);
        }
        cleanup() {}
    },
}));

interface Timer {
    delay: number;
    remove: ReturnType<typeof vi.fn>;
    fire(): void;
    config?: { repeat: number; callback: () => void };
}

function setup(level: SpellLevel = 1) {
    const timers: Timer[] = [];
    const graphics: { destroy: ReturnType<typeof vi.fn> }[] = [];
    const tweens: { remove: ReturnType<typeof vi.fn> }[] = [];
    const makeGraphics = () => {
        const g = {
            destroy: vi.fn(),
            setDepth: vi.fn(() => g),
            lineStyle: vi.fn(),
            strokeCircle: vi.fn(),
            lineBetween: vi.fn(),
        };
        graphics.push(g);
        return g;
    };
    const time = {
        delayedCall: vi.fn(
            (delay: number, callback: () => void, _args?: unknown[], scope?: object) => {
                const timer: Timer = { delay, remove: vi.fn(), fire: () => callback.call(scope) };
                timers.push(timer);
                return timer;
            }
        ),
        addEvent: vi.fn((config: { delay: number; repeat: number; callback: () => void }) => {
            const timer: Timer = {
                delay: config.delay,
                remove: vi.fn(),
                fire: config.callback,
                config,
            };
            timers.push(timer);
            return timer;
        }),
    };
    const enemies: Enemy[] = [];
    const scene = {
        time,
        events: { on: vi.fn(), off: vi.fn() },
        add: { graphics: vi.fn(makeGraphics) },
        tweens: {
            add: vi.fn(() => {
                const tween = { remove: vi.fn() };
                tweens.push(tween);
                return tween;
            }),
        },
        enemies: { getChildren: () => enemies },
    };
    const player = {
        boons: { registerHot: vi.fn((_refresh: () => void) => vi.fn()) },
        health: { adjustValue: vi.fn() },
        banes: { modify: (stats: unknown) => stats },
    };
    const spell = new Entangle({
        scene,
        player,
        spellType: "Entangle",
        aoeRadius: 90,
    } as unknown as SpellOptions);
    spell.level = level;
    spell.applyLevel();

    let id = 0;
    const addEnemy = (x: number, y = 0, extra: Partial<Record<string, unknown>> = {}) => {
        const { cc_duration_mult, ...rest } = extra;
        const enemy = Object.create(Enemy.prototype) as Enemy;
        Object.assign(enemy, {
            id: id++,
            x,
            y,
            alive: true,
            active: true,
            base_stats: {},
            stats: {},
            body: { setMaxVelocity: vi.fn(), checkCollision: { none: false } },
            monster: { anims: { pause: vi.fn(), resume: vi.fn() } },
            hit: vi.fn(),
            ...rest,
        });
        if (cc_duration_mult !== undefined)
            Object.defineProperty(enemy, "cc_duration_mult", { value: cc_duration_mult });
        attachEffects(enemy, time as never);
        enemies.push(enemy);
        return enemy;
    };
    // The HoT is the only repeating timer (root expiries are one-shot effects).
    const ticks = () => timers.filter((t) => t.config?.repeat !== undefined);
    return { spell, scene, player, timers, graphics, tweens, addEnemy, ticks };
}

const at = (x: number, y: number) => ({ x, y });

describe("Entangle targeting", () => {
    it("opts out of the primed placement ring", () => {
        const { spell } = setup();
        expect(spell.hidePrimeRing).toBe(true);
    });

    it("takes the nearest 5 living enemies inside the radius, skipping the dead and the far", () => {
        const { spell, addEnemy } = setup();
        const near = [10, 20, 30, 40, 50].map((x) => addEnemy(x));
        const sixth = addEnemy(60);
        const outside = addEnemy(91);
        const dead = addEnemy(1, 0, { alive: false });
        spell.effect(at(0, 0));
        near.forEach((enemy) => expect(enemy.isRooted()).toBe(true));
        for (const enemy of [sixth, outside, dead]) expect(enemy.isRooted()).toBe(false);
    });

    it("measures nearest from the placement point and includes the radius edge", () => {
        const { spell, addEnemy } = setup();
        const edge = addEnemy(190, 100);
        const far = addEnemy(0, 0);
        spell.effect(at(100, 100));
        expect(edge.isRooted()).toBe(true);
        expect(far.isRooted()).toBe(false);
    });

    it("ignores a cast with no ground point", () => {
        const { spell, addEnemy, ticks } = setup();
        const enemy = addEnemy(0);
        spell.effect(undefined);
        expect(enemy.hit).not.toHaveBeenCalled();
        expect(ticks()).toHaveLength(0);
    });
});

describe("Entangle damage and root", () => {
    it("hits for 10 + 0.2 x magic power without a crit", () => {
        const { spell, addEnemy } = setup();
        const enemy = addEnemy(10);
        spell.effect(at(0, 0));
        expect(enemy.hit).toHaveBeenCalledWith({
            power: 30,
            type: "magic",
            crit: false,
            source: { kind: "spell", id: "Entangle" },
        });
    });

    it.each([1, 2, 3] as const)("keeps the hit fixed at level %i", (level) => {
        const { spell, addEnemy } = setup(level);
        const enemy = addEnemy(10);
        spell.effect(at(0, 0));
        expect(enemy.hit).toHaveBeenCalledWith(expect.objectContaining({ power: 30 }));
    });

    it.each([
        [1, 3000],
        [2, 4050],
        [3, 5400],
    ] as const)("roots for the level-scaled duration at L%i", (level, ms) => {
        const { spell, addEnemy, timers } = setup(level);
        addEnemy(10);
        spell.effect(at(0, 0));
        expect(timers[0]!.delay).toBeCloseTo(ms);
    });

    it("halves the root on a boss (CC resistance)", () => {
        const { spell, addEnemy, timers } = setup();
        const boss = addEnemy(10, 0, { cc_duration_mult: 0.5 });
        spell.effect(at(0, 0));
        expect(boss.isRooted()).toBe(true);
        expect(timers[0]!.delay).toBe(1500);
    });

    it("holds the enemy still until the root expires", () => {
        const { spell, addEnemy, timers } = setup();
        const enemy = addEnemy(10);
        spell.effect(at(0, 0));
        expect(enemy.body?.setMaxVelocity).toHaveBeenCalledWith(0, 0);
        timers[0]!.fire();
        expect(enemy.isRooted()).toBe(false);
    });

    it("leaves an enemy rooted by another source when this root ends", () => {
        const { spell, addEnemy } = setup();
        const enemy = addEnemy(10);
        const other = {};
        spell.effect(at(0, 0));
        rootEnemy(enemy, other, 9);
        releaseRoot(enemy, spell);
        expect(enemy.isRooted()).toBe(true);
    });

    it("does not root or count an enemy the hit kills", () => {
        const { spell, addEnemy, ticks } = setup();
        const doomed = addEnemy(10, 0, {
            hit: vi.fn(function (this: { alive: boolean }) {
                this.alive = false;
            }),
        });
        spell.effect(at(0, 0));
        expect(doomed.isRooted()).toBe(false);
        expect(ticks()).toHaveLength(0);
    });
});

describe("Entangle HoT", () => {
    it("heals 16 per rooted enemy each second for 4 ticks", () => {
        const { spell, addEnemy, player, ticks } = setup();
        [10, 20, 30].forEach((x) => addEnemy(x));
        spell.effect(at(0, 0));
        const [hot] = ticks();
        expect(hot!.delay).toBe(1000);
        expect(hot!.config?.repeat).toBe(3);
        hot!.fire();
        expect(player.health.adjustValue).toHaveBeenCalledWith(48, "heal", false);
    });

    it("scales the heal with level power and not the tick count", () => {
        const { spell, addEnemy, player, ticks } = setup(3);
        addEnemy(10);
        spell.effect(at(0, 0));
        ticks()[0]!.fire();
        expect(player.health.adjustValue).toHaveBeenCalledWith(expect.closeTo(28.8), "heal", false);
        expect(ticks()[0]!.config?.repeat).toBe(3);
    });

    it("counts at most 5 contributors", () => {
        const { spell, addEnemy, player, ticks } = setup();
        for (let i = 0; i < 8; i++) addEnemy(i * 5);
        spell.effect(at(0, 0));
        ticks()[0]!.fire();
        expect(player.health.adjustValue).toHaveBeenCalledWith(80, "heal", false);
    });

    it("refreshes rather than stacks on a new successful cast", () => {
        const { spell, addEnemy, ticks } = setup();
        addEnemy(10);
        spell.effect(at(0, 0));
        const first = ticks()[0];
        spell.effect(at(0, 0));
        expect(first!.remove).toHaveBeenCalled();
        expect(ticks()).toHaveLength(2);
    });

    it("keeps a running HoT when a cast roots nothing", () => {
        const { spell, addEnemy, ticks } = setup();
        const enemy = addEnemy(10);
        spell.effect(at(0, 0));
        enemy.alive = false;
        spell.effect(at(0, 0));
        expect(ticks()[0]!.remove).not.toHaveBeenCalled();
        expect(ticks()).toHaveLength(1);
    });
});

describe("Entangle lifecycle", () => {
    it("cleanup releases the HoT, timers, tweens and graphics, idempotently", () => {
        const { spell, scene, addEnemy, timers, graphics, tweens } = setup();
        addEnemy(10);
        spell.effect(at(0, 0));
        spell.cleanup();
        spell.cleanup();
        // timers[0] is the enemy's root expiry, released by the enemy itself.
        timers.slice(1).forEach((timer) => expect(timer.remove).toHaveBeenCalled());
        graphics.forEach((g) => expect(g.destroy).toHaveBeenCalledTimes(1));
        tweens.forEach((tween) => expect(tween.remove).toHaveBeenCalled());
        expect(scene.events.off).toHaveBeenCalledWith("player:dead", spell.clearHot, spell);
    });

    it("stops the HoT when the player dies", () => {
        const { spell, scene, addEnemy, ticks } = setup();
        addEnemy(10);
        spell.effect(at(0, 0));
        expect(scene.events.on).toHaveBeenCalledWith("player:dead", spell.clearHot, spell);
        spell.clearHot();
        expect(ticks()[0]!.remove).toHaveBeenCalled();
    });

    it("removes each enemy's tufts at its own root expiry (boss earlier)", () => {
        const { spell, addEnemy, timers, graphics } = setup();
        addEnemy(10);
        addEnemy(20, 0, { cc_duration_mult: 0.5 });
        spell.effect(at(0, 0));
        // graphics: ring, normal tuft, boss tuft.
        expect(graphics).toHaveLength(3);
        const tufts = timers.filter((t) => !t.config);
        expect(tufts.map((t) => t.delay)).toEqual([3000, 1500]);
        tufts[1]!.fire();
        expect(graphics[2]!.destroy).toHaveBeenCalledTimes(1);
        expect(graphics[1]!.destroy).not.toHaveBeenCalled();
        tufts[0]!.fire();
        expect(graphics[1]!.destroy).toHaveBeenCalledTimes(1);
    });
});

it("refreshes the active HoT snapshot and releases its registration on expiry", () => {
    const { spell, player, addEnemy, ticks } = setup();
    addEnemy(10);
    spell.effect(at(0, 0));
    const refresh = player.boons.registerHot.mock.calls[0]![0] as unknown as () => void;
    const release = player.boons.registerHot.mock.results[0]!.value;
    ticks()[0]!.fire();
    const heal = player.health.adjustValue.mock.calls[0];
    refresh();
    expect(ticks()[0]!.remove).toHaveBeenCalled();
    expect(player.health.adjustValue).toHaveBeenCalledTimes(1);
    for (let i = 0; i < 4; i++) ticks()[1]!.fire();
    expect(player.health.adjustValue.mock.calls[4]).toEqual(heal);
    expect(release).toHaveBeenCalledOnce();
});
