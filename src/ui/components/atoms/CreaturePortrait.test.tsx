import { describe, it, expect } from "vitest";
import enemyAtlas from "../../../../public/graphics/atlas/atlas-enemy.json";
import bestiaryAtlas from "../../../../public/graphics/atlas/atlas-bestiary.json";
import { portraitFrame } from "./CreaturePortrait";
import { BESTIARY_SPECIES } from "@/lib/bestiary";

describe("portraitFrame (#636)", () => {
    it("has a portrait for every species", () => {
        for (const id of BESTIARY_SPECIES) expect(portraitFrame(id)).not.toBeNull();
    });

    it("takes a bestiary creature's first idle cell (row 2 of its sheet)", () => {
        const sheet = bestiaryAtlas.frames.find((f) => f.filename === "troll")!.frame;
        expect(portraitFrame("troll")).toMatchObject({
            image: "atlas-bestiary.png",
            x: sheet.x,
            y: sheet.y + 64 + 10,
            w: 24,
            h: 22,
            scale: 2,
        });
    });

    it("takes an original creature's first idle frame from its sheet", () => {
        // baby-ghoul idles on frames 12–17 of a 6-wide grid of 24×30 cells.
        const sheet = enemyAtlas.textures[0]!.frames.find(
            (f) => f.filename === "baby-ghoul"
        )!.frame;
        expect(portraitFrame("baby-ghoul")).toMatchObject({
            image: "atlas-enemy.png",
            x: sheet.x,
            y: sheet.y + 60,
            w: 24,
            h: 30,
            scale: 1,
        });
    });

    it("has none for an unknown id", () => {
        expect(portraitFrame("dragon")).toBeNull();
    });
});
