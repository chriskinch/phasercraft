// Bakes the 15 monster-part icons (#630) into their own atlas and the UI:
//   public/graphics/atlas/monster-parts.png + .json — frames keyed by part id,
//     each in its own cell with a transparent gutter (see layoutPartsAtlas);
//   public/graphics/images/loot/crafting/<id>.png — the LootIcon images.
//
// Not added to crafting.png: that atlas packs its frames edge to edge, and a
// drop drawn scaled samples a texel past its frame, so a part placed beside
// scrap/cloth/ichor bled into their edges (caught by the equivalence check).
//
//   npm run parts:build                      # regenerate the committed files
//   npm run parts:build -- --preview out.png # also write a 4× preview strip
//
// Deterministic: a re-run rewrites identical files. File IO only — pixel logic
// lives in src/helpers/monsterPartIcons.ts (unit-tested). PNGs are encoded by
// ./png.ts (node:zlib, not sharp).
import { writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { encodePng } from "./png.ts";
import {
    blitIcon,
    buildPartIcon,
    ICON_SIZE,
    layoutPartsAtlas,
    PART_ICON_RECIPES,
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

const names = Object.keys(PART_ICON_RECIPES);
const layout = layoutPartsAtlas(names);
const atlas: RgbaImage = {
    width: layout.width,
    height: layout.height,
    data: new Uint8Array(layout.width * layout.height * 4),
};

const icons: RgbaImage[] = [];
for (const name of names) {
    const recipe = PART_ICON_RECIPES[name];
    const source =
        recipe!.src === undefined ? null : await decode(path.join(RAVEN_DIR, `${recipe!.src}.png`));
    const icon = buildPartIcon(source, recipe!);
    const { frame } = layout.frames.find((f) => f.filename === name)!;
    blitIcon(atlas, icon, frame.x, frame.y);
    writeFileSync(path.join(LOOT_DIR, `${name}.png`), encodePng(icon));
    icons.push(icon);
}

writeFileSync(path.join(ATLAS_DIR, "monster-parts.png"), encodePng(atlas));
writeFileSync(
    path.join(ATLAS_DIR, "monster-parts.json"),
    JSON.stringify(
        {
            frames: layout.frames,
            meta: {
                image: "monster-parts.png",
                format: "RGBA8888",
                size: { w: layout.width, h: layout.height },
                scale: 1,
            },
        },
        null,
        4
    ) + "\n"
);
console.log(`wrote monster-parts atlas (${names.length} frames) + ${names.length} loot icons`);

const previewIdx = process.argv.indexOf("--preview");
if (previewIdx > 0 && process.argv[previewIdx + 1]) {
    const out = path.resolve(process.argv[previewIdx + 1]!);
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
