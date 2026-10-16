// Schematic world-drop sprites (Blacksmith Step 4b): one book per dropper tier,
// colour-coded along the item-quality ladder (grey → green → blue → purple →
// orange → red). Pure, engine-free palette swap of `loot/book/book_12.png`'s
// cover; `scripts/build-schematic-icons.ts` does the file IO, and the committed
// PNGs are checked against this module by `schematicSprites.test.ts`.
//
// No Phaser, no DOM, no Node built-ins: imported with an explicit `.ts` extension by
// the Node build script (type stripping), so keep it to erasable TypeScript.
import type { RgbaImage } from "./scrollSprites";

type RGB = readonly [number, number, number];

/** The source book and where the baked tier books are written (under images/). */
export const SCHEMATIC_SOURCE = "loot/book/book_12.png";
export const SCHEMATIC_TIERS = [1, 2, 3, 4, 5, 6] as const;
export const schematicImage = (tier: number) => `loot/schematic/tier-${tier}.png`;

// The source cover's four colours, darkest last but one: main, shade, dark, highlight.
export const SOURCE_COVER: readonly RGB[] = [
    [1, 117, 149],
    [1, 84, 118],
    [1, 57, 93],
    [32, 214, 199],
];

// Each tier's replacement for SOURCE_COVER, entry for entry.
export const TIER_COVERS: Record<number, readonly RGB[]> = {
    1: [
        [150, 150, 150],
        [112, 112, 112],
        [78, 78, 78],
        [220, 220, 220],
    ],
    2: [
        [0, 150, 40],
        [0, 110, 30],
        [0, 75, 25],
        [90, 230, 110],
    ],
    3: [
        [0, 100, 220],
        [0, 72, 170],
        [0, 48, 120],
        [90, 180, 255],
    ],
    4: [
        [140, 40, 220],
        [105, 25, 170],
        [70, 15, 120],
        [200, 140, 255],
    ],
    5: [
        [235, 135, 0],
        [185, 100, 0],
        [130, 65, 0],
        [255, 210, 110],
    ],
    6: [
        [200, 30, 40],
        [150, 20, 30],
        [100, 12, 22],
        [255, 120, 110],
    ],
};

/** The source book with its cover recoloured for `tier`; every other pixel kept. */
export const buildSchematicSprite = (source: RgbaImage, tier: number): RgbaImage => {
    const cover = TIER_COVERS[tier];
    if (!cover) throw new Error(`no schematic cover for tier ${tier}`);
    const data = new Uint8Array(source.data);
    for (let i = 0; i < data.length; i += 4) {
        const at = SOURCE_COVER.findIndex(
            ([r, g, b]) => data[i] === r && data[i + 1] === g && data[i + 2] === b
        );
        if (at < 0 || data[i + 3] === 0) continue;
        [data[i], data[i + 1], data[i + 2]] = cover[at];
    }
    return { width: source.width, height: source.height, data };
};
