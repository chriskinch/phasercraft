// Bakes the 15 monster-part icons (#630) into the crafting atlas and the UI:
//   public/graphics/atlas/crafting.png + crafting.json — frames keyed by part id,
//     added after the last existing frame (existing frames are never moved);
//   public/graphics/images/loot/crafting/<id>.png — the LootIcon images.
//
//   npm run parts:build                      # regenerate the committed files
//   npm run parts:build -- --preview out.png # also write a 4× preview strip
//
// Idempotent: a re-run redraws each part in its existing slot. File IO only —
// pixel logic lives in src/helpers/monsterPartIcons.ts (unit-tested). PNGs are
// encoded by ./png.ts (node:zlib, not sharp).
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { encodePng } from "./png.ts";
import {
    blitIcon,
    buildPartIcon,
    ICON_SIZE,
    PART_ICON_RECIPES,
    placeFrames,
    type AtlasFrame,
} from "../src/helpers/monsterPartIcons.ts";
import type { RgbaImage } from "../src/helpers/scrollSprites.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ATLAS_DIR = path.join(root, "public/graphics/atlas");
const LOOT_DIR = path.join(root, "public/graphics/images/loot/crafting");
const RAVEN_DIR = path.join(
    root,
    "assets/atlas/Raven Fantasy - Pixel Art RPG Icons - Starter Pack/16x16"
);

const decode = async (file: string): Promise<RgbaImage> => {
    const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({
        resolveWithObject: true,
    });
    return { width: info.width, height: info.height, data: new Uint8Array(data) };
};

interface CraftingAtlasJson {
    frames: AtlasFrame[];
    meta: unknown;
}

const jsonPath = path.join(ATLAS_DIR, "crafting.json");
const pngPath = path.join(ATLAS_DIR, "crafting.png");
const json = JSON.parse(readFileSync(jsonPath, "utf8")) as CraftingAtlasJson;
const atlas = await decode(pngPath);

const names = Object.keys(PART_ICON_RECIPES);
json.frames = placeFrames(json.frames, names, atlas.width, atlas.height);

const icons: RgbaImage[] = [];
for (const name of names) {
    const recipe = PART_ICON_RECIPES[name];
    const source =
        recipe.src === undefined ? null : await decode(path.join(RAVEN_DIR, `${recipe.src}.png`));
    const icon = buildPartIcon(source, recipe);
    const { frame } = json.frames.find((f) => f.filename === name)!;
    blitIcon(atlas, icon, frame.x, frame.y);
    writeFileSync(path.join(LOOT_DIR, `${name}.png`), encodePng(icon));
    icons.push(icon);
}

writeFileSync(pngPath, encodePng(atlas));
// TexturePacker's own layout: 2-space indent, no trailing newline.
writeFileSync(jsonPath, JSON.stringify(json, null, 2));
console.log(`wrote crafting atlas (${json.frames.length} frames) + ${names.length} loot icons`);

const previewIdx = process.argv.indexOf("--preview");
if (previewIdx > 0 && process.argv[previewIdx + 1]) {
    const out = path.resolve(process.argv[previewIdx + 1]);
    const strip: RgbaImage = {
        width: icons.length * ICON_SIZE,
        height: ICON_SIZE,
        data: new Uint8Array(icons.length * ICON_SIZE * ICON_SIZE * 4),
    };
    icons.forEach((icon, i) => blitIcon(strip, icon, i * ICON_SIZE, 0));
    await sharp(encodePng(strip))
        .resize(strip.width * 4, strip.height * 4, { kernel: "nearest" })
        .flatten({ background: "#e6f4f8" })
        .png()
        .toFile(out);
    console.log(`wrote preview ${out}`);
}
