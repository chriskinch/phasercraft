// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import {
    readSettings,
    writeSettings,
    DEFAULT_SETTINGS,
    SETTINGS_KEY,
    type Settings,
} from "./settingsStorage";

// Unit tests for the typed settings/storage service (#378). All settings
// persistence goes through here, so these pin the defaults, the JSON round-trip,
// the corrupt-read fallback, and the partial-merge-over-defaults behaviour.

afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
});

describe("showErrors", () => {
    it("defaults to false and a payload without it migrates to the default", () => {
        expect(DEFAULT_SETTINGS.showErrors).toBe(false);
        localStorage.setItem(SETTINGS_KEY, JSON.stringify({ godMode: true, debug: true }));
        expect(readSettings().showErrors).toBe(false);
    });

    it("persists with God mode off (not gated)", () => {
        localStorage.setItem(SETTINGS_KEY, JSON.stringify({ godMode: false, showErrors: true }));
        expect(readSettings().showErrors).toBe(true);
    });
});

describe("readSettings", () => {
    it("returns the defaults when nothing is stored", () => {
        expect(readSettings()).toEqual(DEFAULT_SETTINGS);
    });

    it("round-trips a written value", () => {
        const settings: Settings = {
            godMode: true,
            debug: true,
            showErrors: true,
            installBannerDismissed: true,
            starterItems: true,
            allPassives: true,
            startLocation: "combat",
            spawnDebugOverlay: true,
            minibossDebugReadout: true,
            coordinatesReadout: true,
            spawnRadiusOverride: 200,
            liveCapOverride: 2,
            despawnDelaySeconds: 5,
            minibossChancePerCellOverride: 5,
            sfxVolume: 40,
            dashOverrides: { cooldown: 2 },
            freezeAI: true,
            telegraphOverlay: true,
            dummyWindup: 0.8,
            windupOverrides: { global: 1.5 },
        };
        expect(writeSettings(settings)).toBe(true);
        expect(readSettings()).toEqual(settings);
    });

    it("falls back to defaults on corrupt JSON without throwing", () => {
        vi.spyOn(console, "warn").mockImplementation(() => {});
        localStorage.setItem(SETTINGS_KEY, "{ not valid json");

        expect(() => readSettings()).not.toThrow();
        expect(readSettings()).toEqual(DEFAULT_SETTINGS);
        expect(console.warn).toHaveBeenCalled();
    });

    it("merges a partial stored object over the defaults", () => {
        // Store a payload missing most fields; the defaults should fill them in
        // while the one provided field is preserved.
        localStorage.setItem(SETTINGS_KEY, JSON.stringify({ sfxVolume: 40 }));

        expect(readSettings()).toEqual({ ...DEFAULT_SETTINGS, sfxVolume: 40 });
        expect(readSettings().debug).toBe(false);
        expect(readSettings().installBannerDismissed).toBe(false);
        expect(readSettings().startLocation).toBe("default");
    });

    it("fills the spawn tuning fields in with their defaults for an older payload", () => {
        // A settings payload saved before the spawn tuning existed.
        localStorage.setItem(
            SETTINGS_KEY,
            JSON.stringify({ debug: true, installBannerDismissed: false, startingCoins: 0 })
        );

        const settings = readSettings();
        expect(settings.godMode).toBe(false);
        expect(settings.starterItems).toBe(false);
        expect(settings.allPassives).toBe(false);
        expect(settings.spawnDebugOverlay).toBe(false);
        expect(settings.spawnRadiusOverride).toBe(0);
        expect(settings.liveCapOverride).toBe(0);
        expect(settings.despawnDelaySeconds).toBe(0);
        expect(settings.minibossChancePerCellOverride).toBe(0);
        expect(settings.sfxVolume).toBe(70);
    });

    it("resets the debug settings while God mode is off, e.g. in an older payload", () => {
        localStorage.setItem(
            SETTINGS_KEY,
            JSON.stringify({
                debug: true,
                spawnDebugOverlay: true,
                minibossDebugReadout: true,
                coordinatesReadout: true,
                starterItems: true,
                startLocation: "combat",
                liveCapOverride: 2,
                minibossChancePerCellOverride: 5,
                sfxVolume: 40,
            })
        );

        expect(readSettings()).toEqual({ ...DEFAULT_SETTINGS, sfxVolume: 40 });
    });

    it("returns defaults for a non-object payload", () => {
        localStorage.setItem(SETTINGS_KEY, JSON.stringify("not-an-object"));

        expect(readSettings()).toEqual(DEFAULT_SETTINGS);
    });
});

describe("writeSettings", () => {
    it("serializes the settings under the settings key and reports success", () => {
        const settings: Settings = {
            ...DEFAULT_SETTINGS,
            debug: true,
            starterItems: true,
        };

        expect(writeSettings(settings)).toBe(true);
        expect(localStorage.getItem(SETTINGS_KEY)).toBe(JSON.stringify(settings));
    });

    it("returns false and warns when the write throws, without throwing", () => {
        vi.spyOn(console, "warn").mockImplementation(() => {});
        vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
            throw new DOMException("quota exceeded", "QuotaExceededError");
        });

        expect(writeSettings({ ...DEFAULT_SETTINGS, debug: true, starterItems: true })).toBe(
            false
        );
        expect(console.warn).toHaveBeenCalled();
    });
});

describe("Combat lab settings", () => {
    it("are back at their defaults whenever God mode is off", () => {
        localStorage.setItem(
            SETTINGS_KEY,
            JSON.stringify({
                godMode: false,
                dashOverrides: { cooldown: 2 },
                freezeAI: true,
                telegraphOverlay: true,
                dummyWindup: 0.8,
            })
        );
        const settings = readSettings();
        expect(settings.dashOverrides).toEqual({});
        expect(settings.freezeAI).toBe(false);
        expect(settings.dummyWindup).toBe(0);
        expect(settings.telegraphOverlay).toBe(false);
    });
});
