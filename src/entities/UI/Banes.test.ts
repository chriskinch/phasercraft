import { describe, it, expect } from "vitest";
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
