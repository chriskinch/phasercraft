import { describe, it, expect, vi, afterEach } from "vitest";
import { PlayerDash, pointToward, dashBehaviourFor, burstDash, type DashOwner } from "./Dash";
import NavigationMap from "@helpers/pathfinding";
import { DASH_DEFAULTS, clearDashOverrides, setDashOverrides, dashTuning } from "@config/dash";
import type { Rect } from "@helpers/walkability";

interface TweenConfig {
    duration: number;
    onUpdate: (tween: unknown) => void;
    onComplete: (tween: unknown) => void;
}

function setup({ obstacles, held = false }: { obstacles?: Rect[]; held?: boolean } = {}) {
    let config: TweenConfig | undefined;
    let progress = 0;
    const tween = { remove: vi.fn(), getValue: () => progress };
    const clock = { now: 0 };
    const owner = {
        x: 0,
        y: 0,
        alive: true,
        dashing: false,
        body: {
            x: -5,
            y: -10,
            width: 10,
            height: 10,
            setVelocity: vi.fn(),
            updateFromGameObject: vi.fn(),
        },
        setPosition: vi.fn(function (this: { x: number; y: number }, x: number, y: number) {
            this.x = x;
            this.y = y;
        }),
        isHeld: () => held,
        cancelForDash: vi.fn(),
        faceDash: vi.fn(),
        endDash: vi.fn(),
    };
    const scene = {
        time: clock,
        navigation: obstacles
            ? new NavigationMap({ x: -1000, y: -1000, width: 2000, height: 2000 }, obstacles)
            : undefined,
        tweens: {
            addCounter: (c: TweenConfig) => {
                config = c;
                return tween;
            },
        },
    };
    const onChange = vi.fn();
    const dash = new PlayerDash(scene as never, owner as unknown as DashOwner, burstDash, onChange);
    const run = (to: number) => {
        progress = to;
        config?.onUpdate(tween);
    };
    const complete = () => config?.onComplete(tween);
    return { dash, owner, clock, run, complete, onChange, config: () => config };
}

afterEach(() => clearDashOverrides());

describe("pointToward", () => {
    it("scales the line from a point to a target to a length", () => {
        expect(pointToward({ x: 0, y: 0 }, { x: 300, y: 0 }, 120)).toEqual({ x: 120, y: 0 });
        expect(pointToward({ x: 5, y: 5 }, { x: 5, y: 5 }, 120)).toEqual({ x: 5, y: 5 });
    });
});

describe("dash tuning", () => {
    it("defaults, then live overrides that ignore bad values, then reset", () => {
        expect(dashTuning()).toEqual(DASH_DEFAULTS);
        setDashOverrides({ distance: 200, cooldown: Number.NaN, duration: -1 });
        expect(dashTuning()).toEqual({ ...DASH_DEFAULTS, distance: 200 });
        clearDashOverrides();
        expect(dashTuning()).toEqual(DASH_DEFAULTS);
    });
});

describe("PlayerDash", () => {
    it("carries the player the dash distance toward the target, then ends", () => {
        const { dash, owner, run, complete, config } = setup();
        expect(dash.dashToward({ x: 300, y: 0 })).toBe(true);
        expect(owner.cancelForDash).toHaveBeenCalled();
        expect(owner.dashing).toBe(true);
        expect(config()?.duration).toBe(DASH_DEFAULTS.duration * 1000);
        run(0.5);
        expect(owner.x).toBeCloseTo(DASH_DEFAULTS.distance / 2);
        run(1);
        complete();
        expect(owner.x).toBeCloseTo(DASH_DEFAULTS.distance);
        expect(owner.dashing).toBe(false);
        expect(owner.endDash).toHaveBeenCalledTimes(1);
    });

    it("stops at a wall", () => {
        const wall = { x: 50, y: -50, width: 20, height: 100 };
        const { dash, owner, run } = setup({ obstacles: [wall] });
        dash.dashToward({ x: 300, y: 0 });
        run(1);
        expect(owner.x).toBeLessThan(50);
        expect(dash.isDashing()).toBe(false);
    });

    it("waits for its cooldown, and reports it", () => {
        const { dash, clock, run, complete, onChange } = setup();
        dash.dashToward({ x: 300, y: 0 });
        expect(onChange).toHaveBeenCalledWith(
            DASH_DEFAULTS.cooldown * 1000,
            DASH_DEFAULTS.cooldown * 1000
        );
        run(1);
        complete();
        clock.now = 1000;
        expect(dash.dashToward({ x: 300, y: 0 })).toBe(false);
        expect(dash.cooldownRemaining()).toBeCloseTo(DASH_DEFAULTS.cooldown - 1);
        clock.now = DASH_DEFAULTS.cooldown * 1000;
        expect(dash.dashToward({ x: 300, y: 0 })).toBe(true);
    });

    it("dodges for the dodge window from its start", () => {
        const { dash, clock } = setup();
        dash.dashToward({ x: 300, y: 0 });
        expect(dash.isDodging()).toBe(true);
        clock.now = DASH_DEFAULTS.dodgeWindow * 1000 + 1;
        expect(dash.isDodging()).toBe(false);
    });

    it("can't start while held, dead, or while another dash owns the player", () => {
        expect(setup({ held: true }).dash.dashToward({ x: 300, y: 0 })).toBe(false);
        const dead = setup();
        dead.owner.alive = false;
        expect(dead.dash.dashToward({ x: 300, y: 0 })).toBe(false);
        const charging = setup();
        charging.owner.dashing = true;
        expect(charging.dash.dashToward({ x: 300, y: 0 })).toBe(false);
    });

    it("every class uses the default burst for now", () => {
        for (const c of ["Warrior", "Mage", "Cleric", "Occultist", "Ranger"])
            expect(dashBehaviourFor(c)).toBe(burstDash);
    });
});
