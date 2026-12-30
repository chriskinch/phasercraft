import { describe, expect, it } from "vitest";
import type { SignatureAbilityDef } from "@/types/game";
import { anyZoneContains, reachOf, zoneContains, zonesFor } from "./zones";

const charge: SignatureAbilityDef = {
    kind: "signature",
    name: "Charge",
    shape: "line",
    size: 200,
    windup: 0.8,
    damage: 2.5,
    cooldown: [6, 10],
};
const origin = { x: 0, y: 0 };
const east = { x: 100, y: 0 };

describe("signature zones", () => {
    it("a line runs from the enemy toward the target, size long and width wide", () => {
        const [line] = zonesFor(charge, origin, east);
        expect(zoneContains(line!, { x: 100, y: 0 })).toBe(true);
        expect(zoneContains(line!, { x: 199, y: 20 })).toBe(true);
        expect(zoneContains(line!, { x: 201, y: 0 })).toBe(false);
        expect(zoneContains(line!, { x: -5, y: 0 })).toBe(false);
        expect(zoneContains(line!, { x: 100, y: 30 })).toBe(false);
    });

    it("a sideways step of a dash leaves the line", () => {
        const [line] = zonesFor(charge, origin, east);
        expect(zoneContains(line!, { x: 100, y: -120 })).toBe(false);
    });

    it("a cone covers only its spread", () => {
        const [cone] = zonesFor({ ...charge, shape: "cone", size: 140, spread: 60 }, origin, east);
        expect(zoneContains(cone!, { x: 100, y: 50 })).toBe(true);
        expect(zoneContains(cone!, { x: 50, y: 100 })).toBe(false);
        expect(zoneContains(cone!, { x: 150, y: 0 })).toBe(false);
    });

    it("a half circle covers the front, not the back", () => {
        const [half] = zonesFor({ ...charge, shape: "halfCircle", size: 100 }, origin, east);
        expect(zoneContains(half!, { x: 10, y: 90 })).toBe(true);
        expect(zoneContains(half!, { x: -10, y: 0 })).toBe(false);
    });

    it("a ring covers its band except the gap", () => {
        const [ring] = zonesFor(
            { ...charge, shape: "ring", size: 100, width: 30, gap: 60 },
            origin,
            east,
            () => 0
        );
        expect(zoneContains(ring!, { x: 0, y: 85 })).toBe(true);
        expect(zoneContains(ring!, { x: 0, y: 50 })).toBe(false);
        expect(zoneContains(ring!, { x: 85, y: 0 })).toBe(false);
    });

    it("a fan lays count lines, centred on the target", () => {
        const zones = zonesFor({ ...charge, shape: "fan", count: 3, spread: 30 }, origin, east);
        expect(zones).toHaveLength(3);
        expect(zones.every((z) => z.shape === "line")).toBe(true);
        expect(anyZoneContains(zones, { x: 150, y: 0 })).toBe(true);
    });

    it("a thrown circle sits on the target, with extra circles scattered near it", () => {
        const zones = zonesFor(
            { ...charge, shape: "circle", size: 50, at: "target", count: 3 },
            origin,
            east,
            () => 0.5
        );
        expect(zones).toHaveLength(3);
        expect(zones[0]!.origin).toEqual(east);
        expect(zoneContains(zones[0]!, east)).toBe(true);
    });

    it("reach is the zone's size, or the attack range for a thrown zone", () => {
        expect(reachOf(charge, 40)).toBe(200);
        expect(reachOf({ ...charge, shape: "circle", size: 80, at: "target" }, 300)).toBe(300);
        expect(reachOf({ ...charge, reach: 90 }, 40)).toBe(90);
    });
});
