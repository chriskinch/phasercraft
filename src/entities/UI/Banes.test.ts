import { describe, it, expect, vi } from "vitest";
import Banes from "./Banes";
import Enemy from "@entities/Enemy/Enemy";
import Effects from "@entities/Effects/Effects";
import { attachEffects } from "@entities/Effects/testEffects";
import { Events, Time } from "phaser";
import { rootEnemy } from "@entities/Enemy/EnemyRoots";

// Constructor-free Enemy on the real prototype, with real Banes and Effects.
function makeBanes(): Banes {
    const enemy = Object.create(Enemy.prototype) as Enemy;
    Object.assign(enemy, { base_stats: { speed: 100 }, stats: { speed: 100 } });
    return new Banes({} as never, enemy);
}

describe("Banes kinds", () => {
    it("queries effect kinds by tag, independently of ids", () => {
        const banes = makeBanes();
        const clock = { addEvent: () => ({ remove: vi.fn() }) };
        const effects = new Effects(clock as never, () => banes.entity.recalculateStats());
        Object.assign(banes.entity, { effects });
        expect(banes.hasKind("weaken")).toBe(false);
        effects.apply({ id: "thrall-weaken", durationMs: 1000 });
        expect(banes.hasKind("weaken")).toBe(true);
        expect(banes.hasKind("slow")).toBe(false);
    });
});

describe("Banes DoTs (#702)", () => {
    function makeDotBanes() {
        const banes = makeBanes();
        const timers: Array<{ remove: ReturnType<typeof vi.fn>; getRemaining: () => number }> = [];
        const time = {
            addEvent: vi.fn(() => {
                const timer = { remove: vi.fn(), getRemaining: () => 1000 };
                timers.push(timer);
                return timer;
            }),
        };
        Object.assign(banes.entity, { alive: true });
        attachEffects(banes.entity, time as never);
        return { banes, time, timers };
    }

    it("creates no DoT state until a DoT is applied, and every query is safe without one", () => {
        const { banes, time } = makeDotBanes();
        expect(banes.dots()).toEqual([]);
        expect(banes.hasDot("burn")).toBe(false);
        expect(banes.hasKind("burn")).toBe(false);
        expect(banes.remainingDotDamage()).toBe(0);
        banes.refreshDots();
        banes.clearDots();
        expect(time.addEvent).not.toHaveBeenCalled();
    });

    it("tags DoTs by kind for hasKind, and clearDots releases their timers", () => {
        const { banes, timers } = makeDotBanes();
        banes.applyDot({ kind: "bleed", source: "player" });
        expect(banes.hasKind("bleed")).toBe(true);
        expect(banes.hasDot("bleed", "enemy")).toBe(false);
        expect(banes.dots()).toMatchObject([{ kind: "bleed", source: "player", stacks: 1 }]);
        banes.clearDots();
        banes.clearDots();
        expect(banes.hasKind("bleed")).toBe(false);
        timers.forEach((timer) => expect(timer.remove).toHaveBeenCalled());
    });

    it("ignores DoTs on a dead enemy", () => {
        const { banes, time } = makeDotBanes();
        Object.assign(banes.entity, { alive: false });
        banes.applyDot({ kind: "poison", source: "player" });
        expect(time.addEvent).not.toHaveBeenCalled();
    });
});

describe("consumeAll banes", () => {
    it("counts distinct DoTs/control/stat banes, frees roots, cancels timers and preserves buffs", () => {
        const banes = makeBanes();
        const sys = { events: new Events.EventEmitter(), game: { loop: { time: 0 } } };
        const clock = new Time.Clock({ sys } as unknown as ConstructorParameters<
            typeof Time.Clock
        >[0]);
        const timers: Phaser.Time.TimerEvent[] = [];
        const add = clock.addEvent.bind(clock);
        clock.addEvent = (config) => {
            const t = add(config);
            vi.spyOn(t, "remove");
            timers.push(t);
            return t;
        };
        Object.assign(banes, { scene: { time: clock, events: new Events.EventEmitter() } });
        const target = banes.entity;
        Object.assign(target, {
            alive: true,
            health: { getValue: () => 1000 },
            hit: vi.fn(),
            body: { setMaxVelocity: vi.fn(), checkCollision: { none: false } },
            monster: { anims: { pause: vi.fn(), resume: vi.fn() } },
        });
        const effects = new Effects(clock, () => target.recalculateStats());
        Object.assign(target, { effects });
        const slowCleanup = vi.fn(),
            cleanup = vi.fn();
        effects.apply({
            id: "thrall-slow",
            durationMs: 10000,
            stats: { speed: -50 },
            onConsumed: slowCleanup,
        });
        effects.apply({ id: "frostbolt", durationMs: 10000 });
        effects.apply({ id: "enfeeble", durationMs: 10000, onConsumed: cleanup });
        effects.apply({ id: "petrify", durationMs: 10000 });
        effects.apply({ id: "battle-stomp", durationMs: 10000 });
        banes.applyDot({ kind: "burn", source: "player" });
        banes.applyDot({ kind: "burn", source: "player" });
        banes.applyDot({ kind: "burn", source: "enemy" });
        banes.applyDot({ kind: "poison", source: "player" });
        rootEnemy(target, {}, clock, 10);
        rootEnemy(target, {}, clock, 10);
        const debuffTimers = [...timers];
        // A buff is no bane: consumeAll leaves it alone.
        const boon = {};
        effects.apply({ id: "haste", source: boon, stats: { speed: 20 } });

        expect(banes.consumeAll()).toBe(7);
        expect(effects.list({ polarity: "debuff" })).toEqual([]);
        expect(banes.dots()).toEqual([]);
        expect(target.roots?.has()).toBe(false);
        expect(target.body.checkCollision.none).toBe(false);
        expect(target.monster.anims.resume).toHaveBeenCalledOnce();
        expect(target.isFrozen()).toBe(false);
        expect(target.isStunned()).toBe(false);
        expect(target.stats.speed).toBe(120);
        expect(effects.has("haste", boon)).toBe(true);
        expect(slowCleanup).toHaveBeenCalledOnce();
        expect(cleanup).toHaveBeenCalledOnce();
        expect(debuffTimers.every((t) => vi.mocked(t.remove).mock.calls.length > 0)).toBe(true);
        for (let now = 50; now <= 12000; now += 50) {
            clock.preUpdate();
            clock.update(now, 50);
        }
        expect(target.hit).not.toHaveBeenCalled();
        expect(banes.consumeAll()).toBe(0);
        expect(slowCleanup).toHaveBeenCalledOnce();
        expect(cleanup).toHaveBeenCalledOnce();
    });
});
