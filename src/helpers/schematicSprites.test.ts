// @vitest-environment node
import { describe, it, expect } from "vitest";
import path from "node:path";
import sharp from "sharp";
import { RECIPES } from "@/types/game";
import {
    buildSchematicSprite,
    SCHEMATIC_SOURCE,
    SCHEMATIC_QUALITIES,
    SOURCE_COVER,
    QUALITY_COVERS,
    schematicImage,
} from "./schematicSprites";
import type { RgbaImage } from "./scrollSprites";

const IMAGES = path.resolve(__dirname, "../../public/graphics/images");

const decode = async (file: string): Promise<RgbaImage> => {
    const { data, info } = await sharp(path.join(IMAGES, file)).ensureAlpha().raw().toBuffer({
        resolveWithObject: true,
    });
    return { width: info.width, height: info.height, data: new Uint8Array(data) };
};

const colours = (img: RgbaImage) => {
    const set = new Set<string>();
    for (let i = 0; i < img.data.length; i += 4)
        if (img.data[i + 3]) set.add(`${img.data[i]},${img.data[i + 1]},${img.data[i + 2]}`);
    return set;
};

describe("schematic sprites", () => {
    it("has one book per recipe quality, each with a distinct cover", () => {
        const qualities = new Set(RECIPES.map((r) => r.result.quality));
        expect([...SCHEMATIC_QUALITIES].sort()).toEqual([...qualities].sort());
        const mains = SCHEMATIC_QUALITIES.map((q) => QUALITY_COVERS[q]![0]!.join());
        expect(new Set(mains).size).toBe(SCHEMATIC_QUALITIES.length);
        SCHEMATIC_QUALITIES.forEach((q) =>
            expect(QUALITY_COVERS[q]).toHaveLength(SOURCE_COVER.length)
        );
    });

    it("recolours only the cover, keeping outline and pages", async () => {
        const source = await decode(SCHEMATIC_SOURCE);
        const book = buildSchematicSprite(source, "epic");
        const sourceColours = colours(source);
        const bookColours = colours(book);
        SOURCE_COVER.forEach((c) => {
            expect(sourceColours.has(c.join())).toBe(true);
            expect(bookColours.has(c.join())).toBe(false);
        });
        QUALITY_COVERS.epic!.forEach((c) => expect(bookColours.has(c.join())).toBe(true));
        for (const c of sourceColours)
            if (!SOURCE_COVER.some((s) => s.join() === c)) expect(bookColours.has(c)).toBe(true);
    });

    it("reproduces the committed books (npm run schematics:build)", async () => {
        const source = await decode(SCHEMATIC_SOURCE);
        for (const quality of SCHEMATIC_QUALITIES) {
            const committed = await decode(schematicImage(quality));
            expect(Buffer.from(committed.data)).toEqual(
                Buffer.from(buildSchematicSprite(source, quality).data)
            );
        }
    });
});
