import { describe, it, expect } from "vitest";
import path from "node:path";
import sharp from "sharp";
import { SCHEMATIC_TIER_RANGE } from "@/lib/schematicDrops";
import {
    buildSchematicSprite,
    SCHEMATIC_SOURCE,
    SCHEMATIC_TIERS,
    SOURCE_COVER,
    TIER_COVERS,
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
    it("has one book per schematic tier, each with a distinct cover", () => {
        expect([...SCHEMATIC_TIERS]).toEqual(
            Array.from(
                { length: SCHEMATIC_TIER_RANGE.max - SCHEMATIC_TIER_RANGE.min + 1 },
                (_, i) => SCHEMATIC_TIER_RANGE.min + i
            )
        );
        const mains = SCHEMATIC_TIERS.map((t) => TIER_COVERS[t][0].join());
        expect(new Set(mains).size).toBe(SCHEMATIC_TIERS.length);
        SCHEMATIC_TIERS.forEach((t) => expect(TIER_COVERS[t]).toHaveLength(SOURCE_COVER.length));
    });

    it("recolours only the cover, keeping outline and pages", async () => {
        const source = await decode(SCHEMATIC_SOURCE);
        const book = buildSchematicSprite(source, 4);
        const sourceColours = colours(source);
        const bookColours = colours(book);
        SOURCE_COVER.forEach((c) => {
            expect(sourceColours.has(c.join())).toBe(true);
            expect(bookColours.has(c.join())).toBe(false);
        });
        TIER_COVERS[4].forEach((c) => expect(bookColours.has(c.join())).toBe(true));
        for (const c of sourceColours)
            if (!SOURCE_COVER.some((s) => s.join() === c)) expect(bookColours.has(c)).toBe(true);
    });

    it("reproduces the committed books (npm run schematics:build)", async () => {
        const source = await decode(SCHEMATIC_SOURCE);
        for (const tier of SCHEMATIC_TIERS) {
            const committed = await decode(schematicImage(tier));
            expect(Buffer.from(committed.data)).toEqual(
                Buffer.from(buildSchematicSprite(source, tier).data)
            );
        }
    });
});
