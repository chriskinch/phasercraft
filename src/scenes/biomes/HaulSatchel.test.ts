import { describe, expect, it, vi } from "vitest";

vi.mock("phaser", () => ({ GameObjects: {}, Scene: class {} }));

import { SATCHEL_ARRIVAL_OFFSET, SATCHEL_PICKUP_RADIUS, satchelSpot } from "./HaulSatchel";

const arrival = { x: 100, y: 200 };

describe("satchelSpot (#1164)", () => {
    it("drops the haul where the player fell, away from the arrival spot", () => {
        expect(satchelSpot({ x: 400, y: 250 }, arrival)).toEqual({ x: 400, y: 250 });
        const justOutside = { x: arrival.x + SATCHEL_PICKUP_RADIUS + 1, y: arrival.y };
        expect(satchelSpot(justOutside, arrival)).toEqual(justOutside);
    });

    it("moves a death near the arrival spot out along the same direction", () => {
        expect(satchelSpot({ x: arrival.x - 10, y: arrival.y }, arrival)).toEqual({
            x: arrival.x - SATCHEL_ARRIVAL_OFFSET,
            y: arrival.y,
        });
        // On the pickup radius itself still counts as near.
        expect(
            satchelSpot({ x: arrival.x, y: arrival.y - SATCHEL_PICKUP_RADIUS }, arrival)
        ).toEqual({ x: arrival.x, y: arrival.y - SATCHEL_ARRIVAL_OFFSET });
    });

    it("moves a death right on the arrival spot straight down", () => {
        const below = { x: arrival.x, y: arrival.y + SATCHEL_ARRIVAL_OFFSET };
        expect(satchelSpot(arrival, arrival)).toEqual(below);
        expect(satchelSpot({ x: arrival.x + 0.4, y: arrival.y }, arrival)).toEqual(below);
    });
});
