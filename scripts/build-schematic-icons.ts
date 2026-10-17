// Bakes the schematic world-drop books, one per recipe quality (Blacksmith Steps 4b/4c):
//   public/graphics/images/loot/schematic/<quality>.png
//
//   npm run schematics:build
//
// Deterministic: a re-run rewrites identical files. File IO only — pixel logic
// lives in src/helpers/schematicSprites.ts (unit-tested). PNGs are encoded by
// ./png.ts (node:zlib, not sharp).
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { encodePng } from "./png.ts";
import {
    buildSchematicSprite,
    SCHEMATIC_SOURCE,
    SCHEMATIC_QUALITIES,
    schematicImage,
} from "../src/helpers/schematicSprites.ts";
import type { RgbaImage } from "../src/helpers/scrollSprites.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const IMAGES = path.join(root, "public/graphics/images");

const { data, info } = await sharp(path.join(IMAGES, SCHEMATIC_SOURCE))
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
const source: RgbaImage = { width: info.width, height: info.height, data: new Uint8Array(data) };

for (const quality of SCHEMATIC_QUALITIES) {
    const out = path.join(IMAGES, schematicImage(quality));
    mkdirSync(path.dirname(out), { recursive: true });
    writeFileSync(out, encodePng(buildSchematicSprite(source, quality)));
}
console.log(`wrote ${SCHEMATIC_QUALITIES.length} schematic books`);
