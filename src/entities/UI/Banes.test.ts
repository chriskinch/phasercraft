import { describe, it, expect, vi } from "vitest";
import Banes from "./Banes";
import Effects from "@entities/Effects/Effects";
import { Events, Time } from "phaser";
import { rootEnemy } from "@entities/Enemy/EnemyRoots";
import type { StatusEffect } from "./StatusEffects";
import type Enemy from "@entities/Enemy/Enemy";

// Constructor-free fake on the real prototype.
function makeBanes(): Banes {
    const banes = Object.create(Banes.prototype) as Banes;
    banes.entity = { base_stats: { speed: 100 }, stats: { speed: 100 } } as unknown as Enemy;
    return banes;
}

const bane = (extra: Partial<StatusEffect>) =>
    ({ name: "b", duration: 1, value: {}, ...extra }) as StatusEffect;

describe("Banes.calculate stun", () => {
    it("queries active semantic tags independently of spell names", () => {
        const banes = makeBanes();
        const effects = [bane({ name: "unrelated-source", kind: "weaken" })];
        banes.getChildren = () => effects;
        expect(banes.hasKind("weaken")).toBe(true);
        effects.length = 0;
        effects.push(bane({ name: "enfeeble" }));
        expect(banes.hasKind("weaken")).toBe(false);
    });
    it("is stunned while any active bane stuns, and recovers when it expires", () => {
        const banes = makeBanes();
        const slow = bane({ value: { speed: (bs: number) => -bs * 0.5 } });
        const stun = bane({ stun: true });

        banes.calculate([slow, stun]);
        expect(banes.stunned).toBe(true);
        expect(banes.entity.stats.speed).toBe(50);

        banes.calculate([slow]);
        expect(banes.stunned).toBe(false);
    });
});

describe("Banes slow consumption", () => {
    it("consumes all semantic slow sources and expiry timers, preserves stun and untagged stats", () => {
        const banes = makeBanes();
        const removed: string[] = [];
        const cleaned: Enemy[] = [];
        const slow = bane({
            name: "arbitrary-a",
            cc: "slow",
            onSlowConsumed: (enemy) => cleaned.push(enemy),
        });
        const tagged = bane({ name: "arbitrary-b", kind: "slow" });
        const stun = bane({ name: "stun", stun: true });
        const untagged = bane({ name: "frostbolt", value: { speed: -20 } });
        const children = new Set([slow, tagged, stun, untagged]);
        banes.getChildren = () => [...children];
        banes.remove = ((effect: StatusEffect) => {
            children.delete(effect);
            return banes;
        }) as typeof banes.remove;
        banes.timers = Object.fromEntries(
            [...children].map((effect) => [
                effect.name,
                { remove: () => removed.push(effect.name) },
            ])
        ) as unknown as typeof banes.timers;
        banes.calculate([...children]);
        expect(banes.hasSlow()).toBe(true);
        banes.consumeSlows();
        banes.consumeSlows();
        expect([...children]).toEqual([stun, untagged]);
        expect(removed).toEqual([slow.name, tagged.name]);
        expect(cleaned).toEqual([banes.entity]);
        expect(Object.keys(banes.timers)).toEqual([stun.name, untagged.name]);
        expect(banes.stunned).toBe(true);
        expect(banes.entity.stats.speed).toBe(80);
        expect(banes.hasSlow()).toBe(false);
    });
});

describe("Banes frozen (#698)", () => {
    function makeTracked(effects: StatusEffect[]) {
        const banes = makeBanes();
        const removed: string[] = [];
        const children = new Set(effects);
        banes.getChildren = () => [...children];
        banes.remove = ((effect: StatusEffect) => {
            children.delete(effect);
            return banes;
        }) as typeof banes.remove;
        banes.timers = Object.fromEntries(
            effects.map((effect) => [effect.name, { remove: () => removed.push(effect.name) }])
        ) as unknown as typeof banes.timers;
        banes.calculate([...children]);
        return { banes, children, removed };
    }

    it("counts a frozen bane as stunned", () => {
        const { banes } = makeTracked([bane({ name: "petrify", frozen: true })]);
        expect(banes.frozen).toBe(true);
        expect(banes.stunned).toBe(true);
        banes.calculate([]);
        expect(banes.frozen).toBe(false);
        expect(banes.stunned).toBe(false);
    });

    it("endFrozen ends only frozen banes and their timers; other stuns keep running", () => {
        const frozen = bane({ name: "petrify", frozen: true, stun: true });
        const stun = bane({ name: "stomp", stun: true });
        const slow = bane({ name: "chill", cc: "slow", value: { speed: -20 } });
        const { banes, children, removed } = makeTracked([frozen, stun, slow]);

        banes.endFrozen();
        banes.endFrozen();

        expect([...children]).toEqual([stun, slow]);
        expect(removed).toEqual(["petrify"]);
        expect(banes.frozen).toBe(false);
        expect(banes.stunned).toBe(true);
        expect(banes.entity.stats.speed).toBe(80);
    });

    it("resists a frozen-only bane's duration on a boss (#108)", () => {
        const banes = makeBanes();
        Object.assign(banes.entity, { cc_duration_mult: 0.5 });
        const durationFor = (effect: StatusEffect) =>
            (banes as unknown as { durationFor(e: StatusEffect): number }).durationFor(effect);
        expect(durationFor(bane({ duration: 4, frozen: true }))).toBe(2);
        expect(durationFor(bane({ duration: 4 }))).toBe(4);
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
        Object.assign(banes, { scene: { time, events: { emit: vi.fn() } } });
        Object.assign(banes.entity, { alive: true });
        banes.getChildren = () => [];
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
        const effects = new Set<StatusEffect>();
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
        const scene = { time: clock, events: new Events.EventEmitter() };
        Object.assign(banes, {
            scene,
            timers: {},
            getChildren: () => [...effects],
            add: (effect: StatusEffect) => {
                effects.add(effect);
                return banes;
            },
            remove: (effect: StatusEffect) => {
                effects.delete(effect);
                return banes;
            },
        });
        const target = banes.entity;
        Object.assign(target, {
            alive: true,
            cc_duration_mult: 1,
            health: { getValue: () => 1000 },
            hit: vi.fn(),
            body: { setMaxVelocity: vi.fn(), checkCollision: { none: false } },
            monster: { anims: { pause: vi.fn(), resume: vi.fn() } },
            syncFrozenPhysics: vi.fn(),
        });
        const slowCleanup = vi.fn(),
            cleanup = vi.fn();
        banes.addEffect(
            bane({
                name: "slow-a",
                kind: "slow",
                value: { speed: -50 },
                onSlowConsumed: slowCleanup,
            })
        );
        banes.addEffect(bane({ name: "slow-b", cc: "slow" }));
        banes.addEffect(bane({ name: "weak", kind: "weaken", onConsumed: cleanup }));
        banes.addEffect(bane({ name: "stone", cc: "frozen", stun: true, frozen: true }));
        banes.addEffect(bane({ name: "stunned", stun: true }));
        banes.applyDot({ kind: "burn", source: "player" });
        banes.applyDot({ kind: "burn", source: "player" });
        banes.applyDot({ kind: "burn", source: "enemy" });
        banes.applyDot({ kind: "poison", source: "player" });
        rootEnemy(target, {}, clock, 10);
        rootEnemy(target, {}, clock, 10);
        const boon = {};
        // Own clock: a buff is no bane, so consumeAll leaves its timer alone.
        const buffClock = { addEvent: () => ({ remove: vi.fn() }) };
        const buffs = new Effects(buffClock as never, () => banes.calculate([...effects]));
        Object.assign(target, { effects: buffs });
        buffs.apply({ id: "haste", source: boon, stats: { speed: 20 } });
        expect(banes.consumeAll()).toBe(7);
        expect(effects.size).toBe(0);
        expect(banes.dots()).toEqual([]);
        expect(target.roots?.has()).toBe(false);
        expect(target.body.checkCollision.none).toBe(false);
        expect(target.monster.anims.resume).toHaveBeenCalledOnce();
        expect(banes.frozen).toBe(false);
        expect(banes.stunned).toBe(false);
        expect(target.stats.speed).toBe(120);
        expect(buffs.has("haste", boon)).toBe(true);
        expect(slowCleanup).toHaveBeenCalledExactlyOnceWith(target);
        expect(cleanup).toHaveBeenCalledExactlyOnceWith(target);
        expect(timers.every((t) => vi.mocked(t.remove).mock.calls.length > 0)).toBe(true);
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
