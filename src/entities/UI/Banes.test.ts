import { describe, it, expect, vi } from "vitest";
import Banes from "./Banes";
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

describe("Banes marks", () => {
    it("renders a shared indicator, tracks independent marks, and releases timer/label on cleanup", () => {
        const banes = makeBanes();
        const timers: { callback: () => void; remove: ReturnType<typeof vi.fn> }[] = [];
        const labels: { destroy: ReturnType<typeof vi.fn>; setText: ReturnType<typeof vi.fn> }[] =
            [];
        const scene = {
            time: {
                addEvent: (config: { callback: () => void }) => {
                    const timer = { callback: config.callback, remove: vi.fn() };
                    timers.push(timer);
                    return timer;
                },
            },
            add: {
                bitmapText: vi.fn(() => {
                    const label = {
                        setOrigin: vi.fn(),
                        setTint: vi.fn(),
                        setText: vi.fn(),
                        destroy: vi.fn(),
                    };
                    label.setOrigin.mockReturnValue(label);
                    label.setTint.mockReturnValue(label);
                    labels.push(label);
                    return label;
                }),
            },
        };
        Object.assign(banes, { scene, timers: {} });
        Object.assign(banes.entity, { alive: true, health: { getValue: () => 100 }, add: vi.fn() });
        const hit = vi.fn();
        const request = {
            kind: "death",
            source: "player" as const,
            durationMs: 6000,
            pendingHit: hit,
        };
        banes.applyMark(request);
        banes.applyMark(request);
        expect(scene.add.bitmapText).toHaveBeenCalledOnce();
        expect(labels[0].setText).toHaveBeenLastCalledWith("MARK ×2");
        timers[0].callback();
        expect(hit).toHaveBeenCalledOnce();
        expect(labels[0].setText).toHaveBeenLastCalledWith("MARK");
        banes.cleanup();
        banes.cleanup();
        timers[1].callback();
        expect(hit).toHaveBeenCalledOnce();
        expect(labels[0].destroy).toHaveBeenCalledOnce();
        expect(banes.marks()).toEqual([]);
    });
});
