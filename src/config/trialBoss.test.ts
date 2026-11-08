// @vitest-environment node
import { describe, it, expect } from "vitest";
import { TRIAL_BOSS, inNukeRadius, nukePower, nukeTelegraph } from "./trialBoss";

const nuke = { charge_ms: 10000, warning_ms: 2000, radius: 100, damage: 15 };

describe("TRIAL_BOSS balance", () => {
    it("has a large HP pool and modest damage next to its nuke", () => {
        const health = TRIAL_BOSS.health_max * TRIAL_BOSS.difficulty;
        const hit = TRIAL_BOSS.damage * TRIAL_BOSS.difficulty;
        expect(health).toBeGreaterThanOrEqual(5000);
        expect(nukePower(hit)).toBeGreaterThan(hit * 10);
    });

    it("charges slowly, with a warning inside the charge, and can be outrun", () => {
        expect(TRIAL_BOSS.nuke.charge_ms).toBeGreaterThanOrEqual(8000);
        expect(TRIAL_BOSS.nuke.warning_ms).toBeLessThan(TRIAL_BOSS.nuke.charge_ms);
        // Base player speed is 100 px/s.
        expect(TRIAL_BOSS.speed).toBeLessThan(100);
    });
});

describe("nukeTelegraph", () => {
    it("fills from empty to the blast radius over the charge", () => {
        expect(nukeTelegraph(0, nuke)).toEqual({ progress: 0, fillRadius: 0, warning: false });
        expect(nukeTelegraph(5000, nuke)).toEqual({
            progress: 0.5,
            fillRadius: 50,
            warning: false,
        });
        expect(nukeTelegraph(10000, nuke).fillRadius).toBe(100);
    });

    it("warns in the last warning_ms", () => {
        expect(nukeTelegraph(7999, nuke).warning).toBe(false);
        expect(nukeTelegraph(8000, nuke).warning).toBe(true);
    });

    it("clamps a late or negative elapsed time", () => {
        expect(nukeTelegraph(12000, nuke).progress).toBe(1);
        expect(nukeTelegraph(-5, nuke).progress).toBe(0);
    });
});

describe("nukePower / inNukeRadius", () => {
    it("deals the nuke multiplier × the boss's damage, rounded", () => {
        expect(nukePower(40, nuke)).toBe(600);
        expect(nukePower(3.3, nuke)).toBe(50);
    });

    it("hits inside the radius, edge included, and misses outside", () => {
        const boss = { x: 0, y: 0 };
        expect(inNukeRadius(boss, { x: 60, y: 80 }, 100)).toBe(true);
        expect(inNukeRadius(boss, { x: 61, y: 80 }, 100)).toBe(false);
    });
});
