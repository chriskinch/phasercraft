import { describe, expect, it, vi } from "vitest";

vi.mock("phaser", () => ({ GameObjects: {}, Scene: class {} }));

import { SATCHEL_ARRIVAL_OFFSET, SATCHEL_PICKUP_RADIUS, satchelSpot } from "./HaulSatchel";

const arrival = { x: 100, y: 200 };
const open = () => true;

describe("satchelSpot (#1164)", () => {
    it("drops the haul where the player fell, away from the arrival spot", () => {
        expect(satchelSpot({ x: 400, y: 250 }, arrival, open)).toEqual({ x: 400, y: 250 });
        const justOutside = { x: arrival.x + SATCHEL_PICKUP_RADIUS + 1, y: arrival.y };
        expect(satchelSpot(justOutside, arrival, open)).toEqual(justOutside);
    });

    it("moves a death near the arrival spot out along the same direction", () => {
        expect(satchelSpot({ x: arrival.x - 10, y: arrival.y }, arrival, open)).toEqual({
            x: arrival.x - SATCHEL_ARRIVAL_OFFSET,
            y: arrival.y,
        });
        // On the pickup radius itself still counts as near.
        expect(
            satchelSpot({ x: arrival.x, y: arrival.y - SATCHEL_PICKUP_RADIUS }, arrival, open)
        ).toEqual({ x: arrival.x, y: arrival.y - SATCHEL_ARRIVAL_OFFSET });
    });

    it("moves a death right on the arrival spot straight down", () => {
        const below = { x: arrival.x, y: arrival.y + SATCHEL_ARRIVAL_OFFSET };
        expect(satchelSpot(arrival, arrival, open)).toEqual(below);
        expect(satchelSpot({ x: arrival.x + 0.4, y: arrival.y }, arrival, open)).toEqual(below);
    });

    it("turns to the nearest open ground when that spot is water or a wall", () => {
        // Died just right of arrival, with everything to the right blocked.
        const spot = satchelSpot(
            { x: arrival.x + 10, y: arrival.y },
            arrival,
            (x) => x <= arrival.x
        );
        expect(spot).toEqual({ x: arrival.x, y: arrival.y + SATCHEL_ARRIVAL_OFFSET });
    });

    it("still drops the haul when nothing around the arrival spot is open", () => {
        expect(satchelSpot(arrival, arrival, () => false)).toEqual({
            x: arrival.x,
            y: arrival.y + SATCHEL_ARRIVAL_OFFSET,
        });
    });
});
