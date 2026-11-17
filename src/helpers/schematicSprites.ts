// Schematic sprites (Blacksmith Steps 4b/4c): one book per recipe quality,
// coloured like the item it teaches (green fine, blue rare, purple epic). Pure,
// engine-free palette swap of `loot/book/book_12.png`'s cover;
// `scripts/build-schematic-icons.ts` does the file IO, and the committed PNGs are
// checked against this module by `schematicSprites.test.ts`.
//
// No Phaser, no DOM, no Node built-ins: imported with an explicit `.ts` extension by
// the Node build script (type stripping), so keep it to erasable TypeScript.
import type { RgbaImage } from "./scrollSprites";

type RGB = readonly [number, number, number];

/** The source book and where the baked books are written (under images/). */
export const SCHEMATIC_SOURCE = "loot/book/book_12.png";
export const SCHEMATIC_QUALITIES = ["fine", "rare", "epic"] as const;
// LootIcon reads `images/loot/<category>/<icon>.png`: category "schematic", icon = quality.
export const SCHEMATIC_ICON_CATEGORY = "schematic";
export const schematicImage = (quality: string) => `loot/${SCHEMATIC_ICON_CATEGORY}/${quality}.png`;

// The source cover's four colours: main, shade, dark, highlight.
export const SOURCE_COVER: readonly RGB[] = [
    [1, 117, 149],
    [1, 84, 118],
    [1, 57, 93],
    [32, 214, 199],
];

// Each recipe quality's replacement for SOURCE_COVER, entry for entry: the item
// quality colours (colorForQuality in lib/armoryClient).
export const QUALITY_COVERS: Record<string, readonly RGB[]> = {
    fine: [
        [0, 150, 40],
        [0, 110, 30],
        [0, 75, 25],
        [90, 230, 110],
    ],
    rare: [
        [0, 100, 220],
        [0, 72, 170],
        [0, 48, 120],
        [90, 180, 255],
    ],
    epic: [
        [140, 40, 220],
        [105, 25, 170],
        [70, 15, 120],
        [200, 140, 255],
    ],
};

/** The source book with its cover recoloured for `quality`; every other pixel kept. */
export const buildSchematicSprite = (source: RgbaImage, quality: string): RgbaImage => {
    const cover = QUALITY_COVERS[quality];
    if (!cover) throw new Error(`no schematic cover for quality ${quality}`);
    const data = new Uint8Array(source.data);
    for (let i = 0; i < data.length; i += 4) {
        const at = SOURCE_COVER.findIndex(
            ([r, g, b]) => data[i] === r && data[i + 1] === g && data[i + 2] === b
        );
        if (at < 0 || data[i + 3] === 0) continue;
        [data[i], data[i + 1], data[i + 2]] = cover[at]!;
    }
    return { width: source.width, height: source.height, data };
};
