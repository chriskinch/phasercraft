import { afterEach, describe, expect, it } from "vitest";
import {
    DUMMY_DEFAULTS,
    dummyWindup,
    setDummyWindup,
    slamDamage,
    slamLands,
    type DummyTarget,
} from "./practiceDummy";

const target = (over: Partial<DummyTarget> & { dodging?: boolean; hp?: number } = {}) =>
    ({
        x: 0,
        y: 0,
        alive: true,
        dash: { isDodging: () => over.dodging ?? false },
        health: { getValue: () => over.hp ?? 1000, stats: { max: 1000 }, adjustValue: () => 0 },
        ...over,
    }) as DummyTarget;

afterEach(() => setDummyWindup(0));

describe("practice dummy", () => {
    const dummy = { x: 0, y: 0 };

    it("lands on a player inside the zone", () => {
        expect(slamLands(dummy, target({ x: DUMMY_DEFAULTS.radius - 1 }))).toBe(true);
    });

    it("misses a player outside the zone", () => {
        expect(slamLands(dummy, target({ x: DUMMY_DEFAULTS.radius + 1 }))).toBe(false);
    });

    it("misses a player in the dash's dodge window, even inside the zone", () => {
        expect(slamLands(dummy, target({ x: 10, dodging: true }))).toBe(false);
    });

    it("never takes the last point of health", () => {
        expect(slamDamage(target({ hp: 1000 }))).toBe(1000 * DUMMY_DEFAULTS.damage);
        expect(slamDamage(target({ hp: 20 }))).toBe(19);
        expect(slamDamage(target({ hp: 1 }))).toBe(0);
    });

    it("uses the Combat lab's windup, or the default when unset", () => {
        expect(dummyWindup()).toBe(DUMMY_DEFAULTS.windup);
        setDummyWindup(0.6);
        expect(dummyWindup()).toBe(0.6);
        setDummyWindup(0);
        expect(dummyWindup()).toBe(DUMMY_DEFAULTS.windup);
    });
});
