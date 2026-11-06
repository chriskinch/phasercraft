// Bake the selected 9×36 Hover Shard into a seamless, 2.56-second pixel hover.
// Run: node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/build-glass-spire.ts
import sharp, { type OverlayOptions } from "sharp";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { GLASS_SPIRE_FRAME } from "../src/config/glassSpire.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = path.join(root, "assets/spritesheets/spells/glass-spire.png");
const { data, info } = await sharp(source)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
if (info.width !== 9 || info.height !== 36) throw new Error("Keep the selected 9×36 silhouette");
const { width, height, count, foot } = GLASS_SPIRE_FRAME;
const frames: OverlayOptions[] = [];
for (let frame = 0; frame < count; frame++) {
    const bob = Math.round(Math.sin((frame / count) * Math.PI * 2) * 2);
    const pixels = Buffer.alloc(width * height * 4);
    const fill = (x: number, y: number, w: number, h: number, color: number[]) => {
        for (let yy = y; yy < y + h; yy++) {
            for (let xx = x; xx < x + w; xx++) pixels.set(color, (yy * width + xx) * 4);
        }
    };
    const shadowWidth = 12 - Math.max(0, -bob);
    fill(16 - Math.floor(shadowWidth / 2), foot - 1, shadowWidth, 2, [76, 67, 60, 180]);
    fill(18 - Math.floor(shadowWidth / 2), foot - 2, shadowWidth - 4, 1, [76, 67, 60, 180]);
    for (let y = 0; y < 36; y++) {
        for (let x = 0; x < 9; x++) {
            const i = (y * 9 + x) * 4;
            pixels.set(data.subarray(i, i + 4), ((y + 8 + bob) * width + x + 11) * 4);
        }
    }
    frames.push({
        input: await sharp(pixels, { raw: { width, height, channels: 4 } })
            .png()
            .toBuffer(),
        left: frame * width,
        top: 0,
    });
}
await sharp({ create: { width: width * count, height, channels: 4, background: "#00000000" } })
    .composite(frames)
    .png()
    .toFile(path.join(root, "public/graphics/spritesheets/spells/glass-spire.png"));
console.log(`Glass Spire: ${count} frames, ${width}×${height}, original 9×36 art preserved`);
