// @vitest-environment node
import { describe, expect, it } from "vitest";
import path from "node:path";
import sharp from "sharp";
import { BASE_SCHOOLS } from "@/config/classes";
import { SCHOOL_COLORS } from "@ui/themes";
import { hexToRgb, SCROLL_ART, SCROLL_FRAME, SCROLL_SIZE } from "./scrollSprites";
import type { RgbaImage } from "./scrollSprites";
import {
    buildSealedScrollAtlas,
    composeSealedIconCells,
    SEALED_ATLAS_IMAGE,
    SEALED_ICON_ART,
    SEALED_ICON_COLOURS,
    SEALED_ICON_SCHOOLS,
    sealedFrameX,
} from "./sealedScrollIcons";

const ATLAS_DIR = path.resolve(__dirname, "../../public/graphics/atlas");

const decode = async (file: string): Promise<RgbaImage> => {
    const { data, info } = await sharp(file)
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
    return { width: info.width, height: info.height, data: new Uint8Array(data) };
};

describe("sealed scroll icon art", () => {
    it("covers every base school, in order", () => {
        expect([...SEALED_ICON_SCHOOLS]).toEqual([...BASE_SCHOOLS]);
    });

    it("is the spell scroll's 15 × 15 outline with every cell coloured", () => {
        expect(SEALED_ICON_ART).toHaveLength(SCROLL_SIZE);
        SEALED_ICON_ART.forEach((row, y) => {
            expect(row).toHaveLength(SCROLL_SIZE);
            // Same silhouette as the spell scroll.
            [...row].forEach((ch, x) => expect(ch === ".").toBe(SCROLL_ART[y]![x] === "."));
        });
        for (const school of SEALED_ICON_SCHOOLS) {
            const cells = composeSealedIconCells(school);
            SEALED_ICON_ART.forEach((row, y) =>
                [...row].forEach((ch, x) => expect(!!cells[y]![x]).toBe(ch !== "."))
            );
        }
    });

    it("tints the seal in the SchoolBadge colour", () => {
        for (const school of SEALED_ICON_SCHOOLS) {
            expect(SEALED_ICON_COLOURS[school].S).toBe(SCHOOL_COLORS[school]);
            // The seal's centre.
            expect(composeSealedIconCells(school)[7]![7]).toEqual(hexToRgb(SCHOOL_COLORS[school]));
        }
    });
});

describe("committed atlas (public/graphics/atlas/sealed-scrolls.png)", () => {
    it("puts each school's 45 px frame side by side", () => {
        expect(sealedFrameX("arcane")).toBe(0);
        expect(sealedFrameX("fire")).toBe(SCROLL_FRAME + 2);
    });

    it("is up to date with the generator (run `npm run scrolls:build`)", async () => {
        const built = buildSealedScrollAtlas();
        const png = await decode(path.join(ATLAS_DIR, SEALED_ATLAS_IMAGE));
        expect([png.width, png.height]).toEqual([built.width, built.height]);
        expect(Buffer.from(png.data).equals(Buffer.from(built.data))).toBe(true);
    });
});
