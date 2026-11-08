import { describe, it, expect, vi } from "vitest";
import Resource from "./Resource";

// Regression tests for the Phase 2 Resource lifecycle fix (issue #307):
// Resource registered RxJS/store subscriptions (player resources) and a
// scene.time regen timer that were never released, leaking listeners and a
// timer firing against a destroyed sprite. cleanup() now tears both down.
// Tested against the real prototype with a constructor-free fake — no Phaser
// boot — matching the HUD lifecycle tests.

interface ResourceUnderTest {
    subscriptions: Array<ReturnType<typeof vi.fn>>;
    tick: { remove: ReturnType<typeof vi.fn> };
    cleanup(): void;
}

function makeResource(): ResourceUnderTest {
    const resource = Object.create(Resource.prototype) as ResourceUnderTest;
    resource.subscriptions = [];
    resource.tick = { remove: vi.fn() };
    return resource;
}

describe("Resource.cleanup", () => {
    it("unsubscribes every store subscription and clears the list", () => {
        const resource = makeResource();
        const unsubscribeA = vi.fn();
        const unsubscribeB = vi.fn();
        resource.subscriptions = [unsubscribeA, unsubscribeB];

        resource.cleanup();

        expect(unsubscribeA).toHaveBeenCalledTimes(1);
        expect(unsubscribeB).toHaveBeenCalledTimes(1);
        expect(resource.subscriptions).toEqual([]);
    });

    it("removes the regeneration timer", () => {
        const resource = makeResource();

        resource.cleanup();

        expect(resource.tick.remove).toHaveBeenCalledTimes(1);
    });

    it("does not throw when there is no regen timer", () => {
        const resource = makeResource();
        (resource as { tick?: unknown }).tick = undefined;
        resource.subscriptions = [vi.fn()];

        expect(() => resource.cleanup()).not.toThrow();
    });

    it("is idempotent: a second call does not unsubscribe again", () => {
        const resource = makeResource();
        const unsubscribe = vi.fn();
        resource.subscriptions = [unsubscribe];

        resource.cleanup();
        resource.cleanup();

        expect(unsubscribe).toHaveBeenCalledTimes(1);
    });
});

// Regen/adjust flow (issue #309). setValue is the clamp + redraw + emit core
// that adjustValue/regenerate funnel through. We exercise the real prototype
// methods against a constructor-free fake stubbing only the seams they touch:
// this.stats, the "current" bar (resized to the fill), its size, and emit().
interface ResourceStatsUnderTest {
    max: number;
    value: number;
    regen_rate: number;
    regen_value: number;
    missing?: number;
}

interface ResourceFlowUnderTest {
    stats: ResourceStatsUnderTest;
    width: number;
    height: number;
    bars: { current: { setDisplaySize: ReturnType<typeof vi.fn> } };
    emit: ReturnType<typeof vi.fn>;
    setValue(new_value: number): void;
    adjustValue(adj: number): void;
    getValue(): number;
    resourcePercent(): number;
    regenerate(): void;
    doTick(): void;
}

function makeFlowResource(stats: Partial<ResourceStatsUnderTest> = {}): ResourceFlowUnderTest {
    const resource = Object.create(Resource.prototype) as ResourceFlowUnderTest;
    resource.stats = {
        max: 100,
        value: 50,
        regen_rate: 1,
        regen_value: 10,
        ...stats,
    };
    resource.width = 40;
    resource.height = 6;
    resource.bars = { current: { setDisplaySize: vi.fn() } };
    resource.emit = vi.fn();
    return resource;
}

describe("Resource.setValue", () => {
    it("sets the value within range and ceils fractional input", () => {
        const resource = makeFlowResource({ value: 50 });

        resource.setValue(60.2);

        expect(resource.stats.value).toBe(61);
    });

    it("clamps above max down to max", () => {
        const resource = makeFlowResource({ max: 100, value: 50 });

        resource.setValue(150);

        expect(resource.stats.value).toBe(100);
    });

    it("clamps below zero up to zero", () => {
        const resource = makeFlowResource({ value: 50 });

        resource.setValue(-30);

        expect(resource.stats.value).toBe(0);
    });

    it("sizes the current bar to the resource percent, full height", () => {
        const resource = makeFlowResource({ max: 200, value: 0 });

        resource.setValue(50);

        expect(resource.bars.current.setDisplaySize).toHaveBeenLastCalledWith(10, 6);
    });

    it("collapses the current bar at zero", () => {
        const resource = makeFlowResource({ max: 200, value: 50 });

        resource.setValue(-10);

        expect(resource.bars.current.setDisplaySize).toHaveBeenLastCalledWith(0, 6);
    });

    it("recomputes the missing amount and emits change", () => {
        const resource = makeFlowResource({ max: 100, value: 50 });

        resource.setValue(80);

        expect(resource.stats.missing).toBe(20);
        expect(resource.emit).toHaveBeenCalledTimes(1);
        expect(resource.emit).toHaveBeenCalledWith("change", resource);
    });
});

describe("Resource.adjustValue", () => {
    it("adds a positive delta to the current value", () => {
        const resource = makeFlowResource({ value: 50 });

        resource.adjustValue(25);

        expect(resource.stats.value).toBe(75);
    });

    it("subtracts a negative delta from the current value", () => {
        const resource = makeFlowResource({ value: 50 });

        resource.adjustValue(-20);

        expect(resource.stats.value).toBe(30);
    });

    it("clamps when the delta would overshoot max", () => {
        const resource = makeFlowResource({ max: 100, value: 95 });

        resource.adjustValue(20);

        expect(resource.stats.value).toBe(100);
    });

    it("clamps when the delta would drop below zero", () => {
        const resource = makeFlowResource({ value: 5 });

        resource.adjustValue(-20);

        expect(resource.stats.value).toBe(0);
    });
});

describe("Resource.getValue / resourcePercent", () => {
    it("returns the current value", () => {
        const resource = makeFlowResource({ value: 42 });

        expect(resource.getValue()).toBe(42);
    });

    it("computes value over max as a percent", () => {
        const resource = makeFlowResource({ max: 80, value: 20 });

        expect(resource.resourcePercent()).toBe(0.25);
    });

    it("returns 0 percent when the value is not above zero", () => {
        const resource = makeFlowResource({ max: 80, value: 0 });

        expect(resource.resourcePercent()).toBe(0);
    });
});

describe("Resource.regenerate", () => {
    it("adds regen_value when below max and regen_rate is positive", () => {
        const resource = makeFlowResource({
            max: 100,
            value: 50,
            regen_rate: 1,
            regen_value: 10,
        });

        resource.regenerate();

        expect(resource.stats.value).toBe(60);
    });

    it("does nothing when already at max", () => {
        const resource = makeFlowResource({
            max: 100,
            value: 100,
            regen_rate: 1,
            regen_value: 10,
        });

        resource.regenerate();

        expect(resource.stats.value).toBe(100);
        expect(resource.emit).not.toHaveBeenCalled();
    });

    it("does nothing when regen_rate is zero (non-regenerating resource)", () => {
        const resource = makeFlowResource({
            max: 100,
            value: 50,
            regen_rate: 0,
            regen_value: 10,
        });

        resource.regenerate();

        expect(resource.stats.value).toBe(50);
        expect(resource.emit).not.toHaveBeenCalled();
    });

    it("never overshoots max on a regen tick", () => {
        const resource = makeFlowResource({
            max: 100,
            value: 95,
            regen_rate: 1,
            regen_value: 10,
        });

        resource.regenerate();

        expect(resource.stats.value).toBe(100);
    });

    it("doTick drives a regenerate cycle", () => {
        const resource = makeFlowResource({
            max: 100,
            value: 50,
            regen_rate: 1,
            regen_value: 10,
        });

        resource.doTick();

        expect(resource.stats.value).toBe(60);
    });
});

describe("Rage.cleanup", () => {
    it("also releases its scene listeners, idempotently", async () => {
        const { default: Rage } = await import("./Rage");
        const rage = Object.create(Rage.prototype) as {
            scene_events: { off: ReturnType<typeof vi.fn> };
            subscriptions: unknown[];
            tick: { remove: ReturnType<typeof vi.fn> };
            generate: () => void;
            cleanup: () => void;
        };
        rage.subscriptions = [];
        rage.tick = { remove: vi.fn() };
        rage.scene_events = { off: vi.fn() };

        rage.cleanup();
        rage.cleanup();

        expect(rage.scene_events.off).toHaveBeenCalledWith("player:attacked", rage.generate, rage);
        expect(rage.scene_events.off).toHaveBeenCalledWith("player:attack", rage.generate, rage);
    });
});

describe("bars", () => {
    type Fake = Record<string, unknown>;

    function makeFake(props: Fake): Resource {
        return Object.assign(Object.create(Resource.prototype), props) as Resource;
    }

    function makeBar() {
        return { x: 0, y: 0, setVisible: vi.fn() };
    }

    describe("Resource.lockGraphicsXY", () => {
        it("pins every bar to the container position plus the resource offset", () => {
            const background = makeBar();
            const current = makeBar();
            const resource = makeFake({
                bars: { background, current },
                container: { x: 100, y: 50 },
                x: 3,
                y: 4,
            });

            resource.lockGraphicsXY();

            expect(background).toMatchObject({ x: 103, y: 54 });
            expect(current).toMatchObject({ x: 103, y: 54 });
        });
    });

    describe("Resource.remove", () => {
        it("hides every bar and destroys the resource", () => {
            const background = makeBar();
            const current = makeBar();
            const destroy = vi.fn();
            const resource = makeFake({ bars: { background, current }, destroy });

            resource.remove();

            expect(background.setVisible).toHaveBeenCalledWith(false);
            expect(current.setVisible).toHaveBeenCalledWith(false);
            expect(destroy).toHaveBeenCalledTimes(1);
        });
    });

    describe("Resource.setRegenerationRate", () => {
        it("creates a paused looping timer whose delay follows the regen rate", () => {
            const timer = {};
            const addEvent = vi.fn().mockReturnValue(timer);
            const resource = makeFake({
                scene: { time: { addEvent } },
                stats: { regen_rate: 2 },
            });

            expect(resource.setRegenerationRate()).toBe(timer);

            expect(addEvent).toHaveBeenCalledWith(
                expect.objectContaining({
                    delay: 2001,
                    loop: true,
                    paused: true,
                    callbackScope: resource,
                })
            );
        });

        it("uses a minimal delay when regen rate is zero", () => {
            const addEvent = vi.fn();
            const resource = makeFake({
                scene: { time: { addEvent } },
                stats: { regen_rate: 0 },
            });

            resource.setRegenerationRate();

            expect(addEvent).toHaveBeenCalledWith(expect.objectContaining({ delay: 1 }));
        });
    });

    describe("Resource.doTick", () => {
        it("regenerates the resource", () => {
            const resource = makeFake({
                stats: { value: 1, max: 10, regen_rate: 1, regen_value: 2 },
                bars: { current: { setDisplaySize: vi.fn() } },
                width: 10,
                height: 2,
                emit: vi.fn(),
            });

            resource.doTick();

            expect(resource.stats.value).toBe(3);
        });
    });

    describe("Resource.drawBar", () => {
        it("adds a tinted, sized white quad at the resource position with the given depth", () => {
            const image = {
                setOrigin: vi.fn().mockReturnThis(),
                setDisplaySize: vi.fn().mockReturnThis(),
                setTint: vi.fn().mockReturnThis(),
                setDepth: vi.fn().mockReturnThis(),
            };
            const add = { image: vi.fn().mockReturnValue(image) };
            const resource = makeFake({ scene: { add }, x: 7, y: 9 });

            const result = resource.drawBar({
                type: "current",
                colour: 0xff0000,
                width: 40,
                height: 6,
                depth: 999,
            });

            expect(result).toBe(image);
            expect(add.image).toHaveBeenCalledWith(7, 9, "__WHITE");
            expect(image.setOrigin).toHaveBeenCalledWith(0, 0);
            expect(image.setDisplaySize).toHaveBeenCalledWith(40, 6);
            expect(image.setTint).toHaveBeenCalledWith(0xff0000);
            expect(image.setDepth).toHaveBeenCalledWith(999);
        });
    });
});

describe("logic", () => {
    interface Fake {
        stats: {
            max: number;
            value: number;
            regen_rate: number;
            regen_value: number;
            missing?: number;
        };
        width: number;
        height: number;
        bars: { current: { setDisplaySize: ReturnType<typeof vi.fn> } };
        tick?: { delay: number; timeScale: number };
        emit: ReturnType<typeof vi.fn>;
        fillBar: () => void;
        setValue: (v: number) => void;
        adjustValue: (v: number) => void;
        resourcePercent: () => number;
        regenerate: () => void;
        setRegen: () => void;
        regenType: (t: string) => string;
        normaliseStat: (k: string) => string;
        selectKeys: (p: string) => string[];
    }

    function makeResource(value = 50, max = 100, regen_rate = 1, regen_value = 5): Fake {
        const r = Object.create(Resource.prototype) as Fake;
        r.stats = { max, value, regen_rate, regen_value };
        r.width = 40;
        r.height = 4;
        r.bars = { current: { setDisplaySize: vi.fn() } };
        r.emit = vi.fn();
        return r;
    }

    describe("Resource.setValue", () => {
        it("clamps to max and to zero", () => {
            const r = makeResource();
            r.setValue(150);
            expect(r.stats.value).toBe(100);
            r.setValue(-10);
            expect(r.stats.value).toBe(0);
        });

        it("rounds fractional values up and tracks missing", () => {
            const r = makeResource();
            r.setValue(20.2);
            expect(r.stats.value).toBe(21);
            expect(r.stats.missing).toBe(79);
        });

        it("resizes the bar and emits change", () => {
            const r = makeResource();
            r.setValue(50);
            expect(r.bars.current.setDisplaySize).toHaveBeenCalledWith(20, 4);
            expect(r.emit).toHaveBeenCalledWith("change", r);
        });

        it("adjustValue applies a delta to the current value", () => {
            const r = makeResource(50);
            r.adjustValue(-20);
            expect(r.stats.value).toBe(30);
        });
    });

    describe("Resource.resourcePercent", () => {
        it("is the value/max ratio, or 0 when empty", () => {
            const r = makeResource(25);
            expect(r.resourcePercent()).toBe(0.25);
            r.stats.value = 0;
            expect(r.resourcePercent()).toBe(0);
        });
    });

    describe("Resource.regenerate", () => {
        it("adds regen_value when regen is on and below max", () => {
            const r = makeResource(50, 100, 1, 5);
            r.regenerate();
            expect(r.stats.value).toBe(55);
        });

        it("does nothing at max or with zero regen rate", () => {
            const full = makeResource(100);
            full.regenerate();
            expect(full.stats.value).toBe(100);
            const off = makeResource(50, 100, 0, 5);
            off.regenerate();
            expect(off.stats.value).toBe(50);
        });
    });

    describe("Resource.setRegen", () => {
        it("rescales the timer relative to the new regen rate", () => {
            const r = makeResource(50, 100, 2);
            r.tick = { delay: 1000, timeScale: 1 };
            r.setRegen();
            expect(r.tick.timeScale).toBe(0.5);
        });

        it("does not throw when no timer exists", () => {
            const r = makeResource(50, 100, 2);
            expect(() => r.setRegen()).not.toThrow();
        });
    });

    describe("Resource key helpers", () => {
        it("maps names to categories, defaulting to resource", () => {
            const r = makeResource();
            expect(r.regenType("health")).toBe("health");
            expect(r.regenType("shield")).toBe("shield");
            expect(r.regenType("rage")).toBe("resource");
        });

        it("builds prefixed keys and strips the prefix", () => {
            const r = makeResource();
            expect(r.selectKeys("health")).toEqual([
                "health_max",
                "health_value",
                "health_regen_value",
                "health_regen_rate",
            ]);
            expect(r.normaliseStat("health_regen_rate")).toBe("regen_rate");
        });
    });
});
