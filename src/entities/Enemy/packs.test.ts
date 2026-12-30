import { describe, expect, it } from "vitest";
import {
    ALERT_STAGGER_MS,
    alertDelay,
    alertReach,
    LEASH_IDLE_MS,
    newPackId,
    shouldLeash,
    shouldBreakOff,
    BREAK_OFF_HEALTH,
    type PackAlertee,
} from "./packs";

// Pack alert and leash rules (#1175), on plain points.

const at = (x: number, pack: string | null, engaged = false, leashing = false): PackAlertee => ({
    x,
    y: 0,
    alive: true,
    pack,
    isEngaged: () => engaged,
    isLeashing: () => leashing,
});

describe("alertReach", () => {
    it("reaches packmates within 300px, not beyond", () => {
        const source = at(0, "a");
        const near = at(290, "a");
        const far = at(320, "a");
        expect(alertReach(source, [source, near, far], false)).toEqual([near]);
    });

    it("reaches other packs only on a hit, within 150px", () => {
        const source = at(0, "a");
        const close = at(100, "b");
        const lone = at(140, null);
        const away = at(200, "b");
        expect(alertReach(source, [close, lone, away], false)).toEqual([]);
        expect(alertReach(source, [close, lone, away], true)).toEqual([close, lone]);
    });

    it("never treats two enemies in no pack as packmates", () => {
        expect(alertReach(at(0, null), [at(250, null)], false)).toEqual([]);
    });

    it("skips the dead, the fighting and the leashing", () => {
        const dead = { ...at(10, "a"), alive: false };
        expect(
            alertReach(at(0, "a"), [dead, at(20, "a", true), at(30, "a", false, true)], true)
        ).toEqual([]);
    });
});

describe("alertDelay", () => {
    it("staggers between 0.2 and 0.6s", () => {
        expect(alertDelay(() => 0)).toBe(ALERT_STAGGER_MS[0]);
        expect(alertDelay(() => 1)).toBe(ALERT_STAGGER_MS[1]);
    });
});

describe("shouldLeash", () => {
    it("gives up past 700px or after 8s without a hit", () => {
        expect(shouldLeash(650, 1000, true)).toBe(false);
        expect(shouldLeash(710, 1000, true)).toBe(true);
        expect(shouldLeash(100, LEASH_IDLE_MS + 1, true)).toBe(true);
    });

    it("never for an enemy that doesn't leash (minibosses, bosses)", () => {
        expect(shouldLeash(5000, 60_000, false)).toBe(false);
    });
});

describe("newPackId", () => {
    it("is new every time", () => {
        expect(newPackId()).not.toBe(newPackId());
    });
});

describe("shouldBreakOff", () => {
    const base = { role: "skirmisher", share: 0.2, alreadyBrokeOff: false, hasCover: true };

    it("breaks off a hurt skirmisher or support with cover", () => {
        expect(shouldBreakOff(base)).toBe(true);
        expect(shouldBreakOff({ ...base, role: "support" })).toBe(true);
    });

    it("never breaks off a brute or a ranged enemy", () => {
        expect(shouldBreakOff({ ...base, role: "brute" })).toBe(false);
        expect(shouldBreakOff({ ...base, role: "ranged" })).toBe(false);
    });

    it("needs a pack to hide behind", () => {
        expect(shouldBreakOff({ ...base, hasCover: false })).toBe(false);
    });

    it("only below 25% health", () => {
        expect(shouldBreakOff({ ...base, share: BREAK_OFF_HEALTH })).toBe(false);
    });

    it("only once per fight", () => {
        expect(shouldBreakOff({ ...base, alreadyBrokeOff: true })).toBe(false);
    });
});
