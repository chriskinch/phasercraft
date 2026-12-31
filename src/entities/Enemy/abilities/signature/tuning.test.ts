import { afterEach, describe, expect, it } from "vitest";
import {
    effectiveWindup,
    resetWindups,
    setDodgeWindowSource,
    tuneWindups,
    windupChanges,
    windupFloor,
} from "./tuning";
import { dashTuning } from "@config/dash";

afterEach(() => {
    resetWindups();
    setDodgeWindowSource(() => dashTuning().dodgeWindow);
});

describe("windup tuning", () => {
    it("uses the base windup by default", () => {
        expect(effectiveWindup(0.8, "boar")).toBeCloseTo(0.8);
        expect(windupChanges()).toEqual({});
    });

    it("stacks the global and species multipliers", () => {
        tuneWindups({ global: 1.5, species: { boar: 1.2 } });
        expect(effectiveWindup(0.8, "boar")).toBeCloseTo(1.44);
        expect(effectiveWindup(0.8, "imp")).toBeCloseTo(1.2);
        expect(windupChanges()).toEqual({ global: 1.5, species: { boar: 1.2 } });
    });

    it("never drops below the dash's dodge window plus 0.3s", () => {
        setDodgeWindowSource(() => 0.25);
        tuneWindups({ global: 0.1 });
        expect(windupFloor()).toBeCloseTo(0.55);
        expect(effectiveWindup(0.8, "boar")).toBeCloseTo(0.55);
    });

    it("a species set back to 1 drops out of the changes", () => {
        tuneWindups({ species: { boar: 1.2 } });
        tuneWindups({ species: { boar: 1 } });
        expect(windupChanges()).toEqual({});
    });
});
