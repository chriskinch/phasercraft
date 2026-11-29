// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
vi.mock("./Spell", () => ({
    default: class {
        cleanup() {}
    },
}));
import Faith from "./Faith";
import type Player from "@entities/Player/Player";

function setup() {
    const timers: { callback: () => void; remove: ReturnType<typeof vi.fn> }[] = [];
    const callbacks = new Set<() => void>();
    const target = {
        health: { adjustValue: vi.fn() },
        boons: {
            registerHot: (refresh: () => void) => {
                callbacks.add(refresh);
                return () => {
                    callbacks.delete(refresh);
                };
            },
        },
    } as unknown as Player;
    const spell = Object.assign(Object.create(Faith.prototype) as Faith, {
        duration: 10,
        frequency: 2,
        type: "heal",
        scene: {
            time: {
                addEvent: (config: { callback: () => void }) => {
                    const timer = { ...config, remove: vi.fn() };
                    timers.push(timer);
                    return timer;
                },
            },
            events: { off: vi.fn() },
        },
        setValue: () => ({ amount: 20, crit: false }),
        augmentParams: () => null,
    });
    return { spell, target, timers, callbacks };
}

describe("Faith refresh lifecycle", () => {
    it("refreshes each active cast without another initial heal and unregisters on expiry", () => {
        const { spell, target, timers, callbacks } = setup();
        spell.effect(target);
        expect(target.health.adjustValue).toHaveBeenCalledTimes(1);
        timers[0]!.callback();
        for (const refresh of callbacks) refresh();
        expect(timers[0]!.remove).toHaveBeenCalledOnce();
        expect(target.health.adjustValue).toHaveBeenCalledTimes(2);
        for (let i = 0; i < 5; i++) timers[1]!.callback();
        expect(callbacks.size).toBe(0);
    });

    it("preserves separate casts and releases all timers on death or cleanup", () => {
        const { spell, target, timers, callbacks } = setup();
        spell.effect(target);
        spell.effect(target);
        expect(callbacks.size).toBe(2);
        spell.clearEffect();
        spell.cleanup();
        spell.cleanup();
        expect(callbacks.size).toBe(0);
        for (const timer of timers) expect(timer.remove).toHaveBeenCalled();
    });
});
