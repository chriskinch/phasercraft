import { describe, expect, it } from "vitest";
import { DASH_DEFAULTS } from "@config/dash";
import { DASH_SLIDERS, changedDash, copyPayload, snap } from "./labValues";

describe("Combat lab values", () => {
    it("snaps a range input's float noise to its step", () => {
        expect(snap(0.15000000000000002, 0.01)).toBe(0.15);
        expect(snap(2.0000001, 0.5)).toBe(2);
        expect(snap(197, 10)).toBe(200);
    });

    it("keeps only the values that differ from the defaults", () => {
        expect(changedDash({ cooldown: 2, distance: DASH_DEFAULTS.distance })).toEqual({
            cooldown: 2,
        });
        expect(changedDash({ duration: Number.NaN })).toEqual({});
    });

    it("copies changed dash values under `dash`, and nothing when nothing changed", () => {
        expect(copyPayload({ cooldown: 2 })).toEqual({ dash: { cooldown: 2 } });
        expect(copyPayload({})).toEqual({});
        expect(copyPayload({ ...DASH_DEFAULTS })).toEqual({});
    });

    it("has a slider for every dash number, with its default in range", () => {
        expect(DASH_SLIDERS.map((s) => s.key).sort()).toEqual(Object.keys(DASH_DEFAULTS).sort());
        for (const s of DASH_SLIDERS) {
            expect(DASH_DEFAULTS[s.key]).toBeGreaterThanOrEqual(s.min);
            expect(DASH_DEFAULTS[s.key]).toBeLessThanOrEqual(s.max);
        }
    });
});
