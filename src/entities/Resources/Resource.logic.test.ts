import { describe, it, expect, vi } from "vitest";
import Resource from "./Resource";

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
