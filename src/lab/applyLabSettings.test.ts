import { afterEach, describe, expect, it } from "vitest";
import { DASH_DEFAULTS, clearDashOverrides, dashTuning } from "@config/dash";
import { DEFAULT_SETTINGS } from "@services/settingsStorage";
import { applyLabSettings } from "./combatLab";
import { isAIFrozen, setAIFrozen } from "./freeze";
import { DUMMY_DEFAULTS, dummyWindup, setDummyWindup } from "./practiceDummy";

afterEach(() => {
    clearDashOverrides();
    setAIFrozen(false);
    setDummyWindup(0);
});

describe("applyLabSettings", () => {
    const lab = {
        ...DEFAULT_SETTINGS,
        dashOverrides: { distance: 200 },
        freezeAI: true,
        dummyWindup: 0.8,
    };

    it("puts the stored Combat lab values into effect with God mode on", () => {
        applyLabSettings({ ...lab, godMode: true });
        expect(dashTuning()).toEqual({ ...DASH_DEFAULTS, distance: 200 });
        expect(isAIFrozen()).toBe(true);
        expect(dummyWindup()).toBe(0.8);
    });

    it("drops overrides no longer stored (Reset)", () => {
        applyLabSettings({ ...lab, godMode: true });
        applyLabSettings({ ...lab, godMode: true, dashOverrides: {} });
        expect(dashTuning()).toEqual(DASH_DEFAULTS);
    });

    it("leaves the game untouched with God mode off", () => {
        applyLabSettings({ ...lab, godMode: true });
        applyLabSettings({ ...lab, godMode: false });
        expect(dashTuning()).toEqual(DASH_DEFAULTS);
        expect(isAIFrozen()).toBe(false);
        expect(dummyWindup()).toBe(DUMMY_DEFAULTS.windup);
    });
});
