import { describe, expect, it, vi } from "vitest";
import { Time } from "phaser";
import Boons from "./Boons";
import { restartEffectTimer } from "./restartEffectTimer";
import type { StatusEffect } from "./StatusEffects";

function setup() {
    const boon = Object.assign(Object.create(Boons.prototype) as Boons, {
        timers: {},
        getChildren: () => [] as StatusEffect[],
    });
    return boon;
}

describe("active boon and HoT duration refresh", () => {
    it("resets elapsed duration and all ticks without firing the payload", () => {
        const callback = vi.fn();
        const timer = new Time.TimerEvent({ delay: 1000, repeat: 4, callback, args: [42] });
        timer.elapsed = 900;
        timer.repeatCount = 1;
        restartEffectTimer(timer);
        expect(timer.elapsed).toBe(0);
        expect(timer.repeatCount).toBe(4);
        expect(timer.callback).toBe(callback);
        expect(timer.args).toEqual([42]);
        expect(callback).not.toHaveBeenCalled();
    });

    it("refreshes only present boons and registered HoTs", () => {
        const boons = setup();
        const active = vi.fn();
        const absent = vi.fn();
        const effect = { name: "active", refreshDuration: active } as unknown as StatusEffect;
        boons.getChildren = () => [effect];
        const timer = new Time.TimerEvent({ delay: 5000 });
        timer.elapsed = 4000;
        boons.timers.active = timer;
        const hot = vi.fn();
        const release = boons.registerHot(hot);
        const expired = boons.registerHot(absent);
        expired();
        expired();
        boons.refreshActive();
        expect(timer.elapsed).toBe(0);
        expect(active).toHaveBeenCalledOnce();
        expect(hot).toHaveBeenCalledOnce();
        expect(absent).not.toHaveBeenCalled();
        release();
        boons.refreshActive();
        expect(hot).toHaveBeenCalledOnce();
    });

    it("releases registrations and blocks refresh after repeated cleanup", () => {
        const boons = setup();
        const hot = vi.fn();
        const release = boons.registerHot(hot);
        boons.cleanup();
        boons.cleanup();
        release();
        boons.registerHot(hot);
        boons.refreshActive();
        expect(hot).not.toHaveBeenCalled();
    });
});
