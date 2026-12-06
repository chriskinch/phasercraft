// @vitest-environment node
import { describe, expect, it } from "vitest";
import path from "node:path";
import sharp from "sharp";
import { BASE_SCHOOLS } from "@/config/classes";
import { SCHOOL_COLORS } from "@ui/themes";
import { DROP_SIZE, hexToRgb } from "./scrollSprites";
import type { RgbaImage } from "./scrollSprites";
import {
    buildSealedDrop,
    SEAL_COLOURS,
    SEAL_SCHOOLS,
    SEALED_DROP_ROWS,
    sealedDropImage,
} from "./sealedScrollSprites";

const IMAGES_DIR = path.resolve(__dirname, "../../public/graphics/images");

const decode = async (file: string): Promise<RgbaImage> => {
    const { data, info } = await sharp(file)
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
    return { width: info.width, height: info.height, data: new Uint8Array(data) };
};

// RGB at (x, y) of a 16 px wide image.
const pixel = (image: RgbaImage, x: number, y: number): number[] => [
    ...image.data.slice((y * image.width + x) * 4, (y * image.width + x) * 4 + 3),
];

describe("sealed scroll drops (public/graphics/images/sealed-drop-<school>.png)", () => {
    it("cover the base schools in order", () => {
        expect([...SEAL_SCHOOLS]).toEqual([...BASE_SCHOOLS]);
    });

    it.each(SEAL_SCHOOLS)("%s's seal is its SchoolBadge colour", (school) => {
        expect(SEAL_COLOURS[school].R).toBe(SCHOOL_COLORS[school]);
        // The seal's body pixel (row 11, column 7 of DROP_ART).
        expect(pixel(buildSealedDrop(school), 7, 11)).toEqual([...hexToRgb(SCHOOL_COLORS[school])]);
    });

    it("are 16 × 16", () => {
        expect(SEALED_DROP_ROWS).toHaveLength(DROP_SIZE);
        for (const row of SEALED_DROP_ROWS) expect(row).toHaveLength(DROP_SIZE);
    });

    it.each(SEAL_SCHOOLS)("%s is up to date with the generator", async (school) => {
        const built = buildSealedDrop(school);
        const png = await decode(path.join(IMAGES_DIR, sealedDropImage(school)));
        expect([png.width, png.height]).toEqual([built.width, built.height]);
        expect(Buffer.from(png.data).equals(Buffer.from(built.data))).toBe(true);
    });
});
