// @vitest-environment node
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import enemyTypes from "@config/enemies.json";
import { readAnchors, rollPack } from "./anchorPacks";

// Fairy Ring POI (#1103): fairies anchor the ring and the Fairy Queen leads
// them on 20% of runs.
const poi = JSON.parse(readFileSync("assets/maps/poi/forest-fairy-ring.tmj", "utf8"));
const objects = poi.layers.find((layer: { name: string }) => layer.name === "POI").objects;
const anchors = readAnchors(objects, {
    scale: 1,
    tileSize: 16,
    isSpecies: (s): s is string => s in enemyTypes,
});
const anchor = anchors[0]!;

describe("Fairy Ring anchor", () => {
    it("is the ring's one anchor: a fairy pack led by the Fairy Queen 20% of runs", () => {
        expect(anchors).toHaveLength(1);
        expect(anchor).toMatchObject({
            species: ["fairy"],
            leader: "fairy-queen",
            leaderChance: 0.2,
        });
    });

    it("rolls the Queen in under 0.2 and leaves her out from 0.2", () => {
        const queen = (roll: number) =>
            rollPack(anchor, () => roll).some((m) => m.id === "fairy-queen" && m.leader);
        expect(queen(0.19)).toBe(true);
        expect(queen(0.2)).toBe(false);
        expect(queen(0.9)).toBe(false);
    });

    it("leads with the Queen and keeps the full fairy pack", () => {
        const members = rollPack(anchor, () => 0);
        expect(members[0]).toMatchObject({ id: "fairy-queen", leader: true });
        expect(members.filter((m) => m.id === "fairy")).toHaveLength(anchor.count);
    });

    it("offers a bonus chest spot", () => {
        expect(objects.map((o: { name: string }) => o.name)).toContain("chest-spot");
    });
});
