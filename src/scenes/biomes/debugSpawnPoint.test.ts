// @vitest-environment node
import { describe, it, expect } from "vitest";
import { findDebugSpawnPoint, DEBUG_SPAWN_GAP, DEBUG_SPAWN_RANGE } from "./debugSpawnPoint";
import type { Rect } from "@helpers/walkability";

const player = { x: 500, y: 500, width: 32, height: 48 };
const size = { width: 24, height: 32 };

const overlaps = (a: Rect, b: Rect) =>
    a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

describe("findDebugSpawnPoint (#623)", () => {
    it("picks the nearest ring, clear of the player, when everything is open", () => {
        const point = findDebugSpawnPoint(player, size, () => true);

        expect(point).not.toBeNull();
        const distance = Math.hypot(point!.x - player.x, point!.y - player.y);
        expect(distance).toBeCloseTo(24 + 16 + DEBUG_SPAWN_GAP);
        const rect = { x: point!.x - 12, y: point!.y - 16, width: 24, height: 32 };
        const body = { x: player.x - 16, y: player.y - 24, width: 32, height: 48 };
        expect(overlaps(rect, body)).toBe(false);
    });

    it("skips blocked spots and returns the first spawnable one", () => {
        // Only land to the player's left is open.
        const point = findDebugSpawnPoint(player, size, (rect) => rect.x + rect.width < player.x);

        expect(point).not.toBeNull();
        expect(point!.x).toBeLessThan(player.x);
    });

    it("widens the search outward when the near rings are blocked", () => {
        const near = 24 + 16 + DEBUG_SPAWN_GAP;
        const point = findDebugSpawnPoint(player, size, (rect) => {
            const cx = rect.x + rect.width / 2;
            const cy = rect.y + rect.height / 2;
            return Math.hypot(cx - player.x, cy - player.y) > near + 100;
        });

        expect(point).not.toBeNull();
        expect(Math.hypot(point!.x - player.x, point!.y - player.y)).toBeGreaterThan(near + 100);
    });

    it("returns null when nothing within range is spawnable", () => {
        expect(findDebugSpawnPoint(player, size, () => false)).toBeNull();
        expect(DEBUG_SPAWN_RANGE).toBeGreaterThan(0);
    });
});
