import { describe, expect, it, vi } from "vitest";
import { Time } from "phaser";
import Boons from "./Boons";
import { restartEffectTimer } from "./restartEffectTimer";
import type { StatusEffect } from "./StatusEffects";
import { fakeClock } from "@entities/Effects/testEffects";

function setup() {
    const clock = fakeClock();
    return { boons: new Boons({ time: clock.clock } as never, {} as never), clock };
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
        const { boons, clock } = setup();
        const active = vi.fn();
        const absent = vi.fn();
        const effect = {
            name: "active",
            duration: 5,
            value: {},
            refreshDuration: active,
        } as unknown as StatusEffect;
        boons.addEffect(effect);
        const [timer] = clock.timers;
        const hot = vi.fn();
        const release = boons.registerHot(hot);
        const expired = boons.registerHot(absent);
        expired();
        expired();
        boons.refreshActive();
        // The boon's expiry restarts at its full duration.
        expect(timer!.remove).toHaveBeenCalledOnce();
        expect(clock.live().map((t) => t.delay)).toEqual([5000]);
        expect(active).toHaveBeenCalledOnce();
        expect(hot).toHaveBeenCalledOnce();
        expect(absent).not.toHaveBeenCalled();
        release();
        boons.refreshActive();
        expect(hot).toHaveBeenCalledOnce();
    });

    it("releases registrations and blocks refresh after repeated cleanup", () => {
        const { boons } = setup();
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
