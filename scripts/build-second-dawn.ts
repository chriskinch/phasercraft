// Pack the generated, transparent five-cast/five-trigger contact sheet into
// fixed-anchor rear/front layers. The game supplies the live hero, map and text.
// Run: node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/build-second-dawn.ts
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { encodePng } from "./png.ts";
import { SECOND_DAWN_FRAME_SIZE } from "../src/config/secondDawnVfx.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = path.join(root, "assets/source/second-dawn/effects.png");
const output = path.join(root, "public/graphics/spritesheets/spells");
const { width, height } = await sharp(source).metadata();
if (!width || !height) throw new Error("Second Dawn source has no dimensions");
const size = SECOND_DAWN_FRAME_SIZE;
const atlasWidth = size * 5;
const atlasHeight = size * 2;
const back = new Uint8Array(atlasWidth * atlasHeight * 4);
const front = new Uint8Array(back.length);
for (let frame = 0; frame < 10; frame++) {
    // Final trigger frame is deliberately clear, including any source fringe noise.
    if (frame === 9) continue;
    const col = frame % 5;
    const row = Math.floor(frame / 5);
    const left = Math.round((col * width) / 5);
    const top = Math.round((row * height) / 2);
    const right = Math.round(((col + 1) * width) / 5);
    const bottom = Math.round(((row + 1) * height) / 2);
    const { data } = await sharp(source)
        .extract({ left, top, width: right - left, height: bottom - top })
        .resize(size, size, { kernel: "nearest" })
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const src = (y * size + x) * 4;
            if (x < 2 || y < 2 || x >= size - 2 || y >= size - 2 || data[src + 3] < 8) continue;
            // Floor centre is below the live sprite's boots. The upper rim,
            // dome and sun render behind it; foreground floor pieces render over ground.
            const layer = y < 154 ? back : front;
            const dst = ((row * size + y) * atlasWidth + col * size + x) * 4;
            layer.set(data.subarray(src, src + 4), dst);
        }
    }
}
mkdirSync(output, { recursive: true });
for (const [name, data] of [
    ["back", back],
    ["front", front],
] as const) {
    writeFileSync(
        path.join(output, `second-dawn-${name}.png`),
        encodePng({ width: atlasWidth, height: atlasHeight, data })
    );
}
