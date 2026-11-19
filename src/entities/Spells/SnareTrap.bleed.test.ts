import { describe, expect, it, vi } from "vitest";
import { Events, Time } from "phaser";
import SnareTrap from "./SnareTrap";
import Banes from "@entities/UI/Banes";
import Effects from "@entities/Effects/Effects";
import Enemy from "@entities/Enemy/Enemy";
import type { HitParams } from "@entities/Enemy/Enemy";
import type { SpellLevel } from "@/types/game";
import { spellPreview } from "@/lib/spellValues";

function setup(attackPower = 0, level: SpellLevel = 1, resistance = 1) {
    const events = new Events.EventEmitter();
    const sys = { events, game: { loop: { time: 0 } } };
    const clock = new Time.Clock({ sys } as unknown as ConstructorParameters<typeof Time.Clock>[0]);
    let now = 0;
    const advance = (ms: number) => {
        for (let elapsed = 0; elapsed < ms; elapsed += 50) {
            now += 50;
            clock.preUpdate();
            clock.update(now, 50);
        }
    };
    const stats = { attack_power: attackPower, magic_power: 99999 };
    const trap = Object.create(SnareTrap.prototype) as SnareTrap;
    Object.assign(trap, {
        scene: { time: clock, events },
        player: { banes: { modify: () => stats }, isCritical: vi.fn(() => true) },
        spellType: "SnareTrap",
        level,
        type: "bleed",
        base: { duration: 6, lifespan: 20 },
    });
    trap.applyLevel();
    const enemy = Object.create(null) as Enemy;
    let hp = 10000;
    Object.assign(enemy, {
        alive: true,
        cc_duration_mult: resistance,
        body: { setMaxVelocity: vi.fn(), checkCollision: { none: false } },
        monster: { anims: { pause: vi.fn(), resume: vi.fn() } },
        health: { getValue: () => hp },
        hit: vi.fn(({ power }: HitParams) => {
            hp -= power;
        }),
    });
    // Real Effects (its DoTs) on the scene clock, ticking through Enemy.dotTick.
    Object.assign(enemy, {
        scene_events: events,
        effects: new Effects(clock, () => {}, {
            onTick: (effect, damage) => Enemy.prototype.dotTick.call(enemy, effect, damage),
        }),
    });
    const banes = new Banes({} as never, enemy);
    enemy.banes = banes;
    const hit = vi.mocked(enemy.hit);
    const total = () => hit.mock.calls.reduce((sum, [params]) => sum + params.power, 0);
    return { trap, enemy, banes, hit, stats, clock, advance, total };
}

describe("Snare Trap additional bleed (#91)", () => {
    it("doubles the L1 base total: 20 on impact plus five 4-damage ticks, then expires", () => {
        const { trap, enemy, hit, banes, advance, total } = setup();
        trap.triggerTrap(enemy);
        expect(total()).toBe(20);
        advance(950);
        expect(hit).toHaveBeenCalledTimes(1);
        advance(50);
        expect(hit).toHaveBeenLastCalledWith({
            power: 4,
            type: "bleed",
            by: { killer: "player", tags: ["bleed"] },
            source: { kind: "dot", id: "bleed" },
        });
        advance(4000);
        expect(total()).toBe(40);
        expect(banes.hasDot("bleed")).toBe(false);
        advance(5000);
        expect(hit).toHaveBeenCalledTimes(6);
    });

    it.each([
        [1, 20, 50],
        [2, 27, 67.5],
        [3, 36, 90],
    ] as const)(
        "scales L%i bleed with attack power and the existing damage curve, matching the preview",
        (level, impact, bleed) => {
            const { trap, enemy, stats, advance, total, hit } = setup(100, level);
            trap.triggerTrap(enemy);
            expect(total()).toBe(impact);
            // The application snapshots effective stats; later gear/buff changes do not alter it.
            stats.attack_power = 1000;
            advance(5000);
            expect(total()).toBeCloseTo(impact + bleed);
            expect(hit.mock.calls.every(([params]) => !params.crit)).toBe(true);
            const preview = spellPreview("SnareTrap", level, { attack_power: 100 });
            expect(preview.rows.find((row) => row.label === "Bleed")?.value).toBe(bleed);
        }
    );

    it("does not shorten bleed when a boss resists the root", () => {
        const { trap, enemy, banes, advance, total } = setup(0, 1, 0.5);
        trap.triggerTrap(enemy);
        advance(3000);
        expect(enemy.body.checkCollision.none).toBe(false);
        expect(banes.hasDot("bleed")).toBe(true);
        advance(2000);
        expect(total()).toBe(40);
    });

    it.each(["death", "cleanup"])("stops ticks on %s", (reason) => {
        const { trap, enemy, banes, hit, advance } = setup();
        trap.triggerTrap(enemy);
        advance(1000);
        if (reason === "death") enemy.alive = false;
        else {
            banes.clearDots();
            banes.clearDots();
        }
        advance(10000);
        expect(hit).toHaveBeenCalledTimes(2);
    });

    it("uses shared group stacking and the original tick cadence", () => {
        const { trap, enemy, banes, advance, total } = setup();
        trap.triggerTrap(enemy);
        advance(1500);
        trap.triggerTrap(enemy);
        expect(banes.dots()[0]).toMatchObject({ stacks: 2, damagePerTick: 8, remainingMs: 4500 });
        advance(4500);
        expect(total()).toBe(84); // Two hits, one single-stack tick and five double-stack ticks.
        expect(banes.hasDot("bleed")).toBe(false);
    });

    it("pauses bleed with the scene clock", () => {
        const { trap, enemy, clock, advance, total } = setup();
        trap.triggerTrap(enemy);
        clock.paused = true;
        advance(2000);
        expect(total()).toBe(20);
        clock.paused = false;
        advance(1000);
        expect(total()).toBe(24);
    });
});
