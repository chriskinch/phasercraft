import { describe, it, expect } from "vitest";
import { IDLE_CAP_MS, freshPacingLog, pacingLogText, tickPacing } from "./pacingLog";

// Playtest pacing log (#1152): active play time with idle gaps capped, and a
// plain-text summary to paste.

describe("pacing log", () => {
    it("counts time between moments", () => {
        expect(tickPacing(freshPacingLog(0), 20_000).playMs).toBe(20_000);
    });

    it("caps an idle gap so a tab left open doesn't count", () => {
        const log = tickPacing(freshPacingLog(0), 10 * 60_000);
        expect(log.playMs).toBe(IDLE_CAP_MS);
        expect(log.lastAt).toBe(10 * 60_000);
    });

    it("summarises play time, levels and deaths as text", () => {
        const log = {
            ...freshPacingLog(0),
            playMs: 2 * 3_600_000 + 5 * 60_000,
            levels: [{ level: 2, playMs: 90_000 }],
            deaths: [{ biome: "Forest", areaLevel: 12, playMs: 3_600_000 }],
        };
        expect(pacingLogText(log)).toBe(
            "Play time: 2h 05m\nLv 2 at 0h 01m\nDied in Forest at Area Lv 12, 1h 00m"
        );
    });
});
