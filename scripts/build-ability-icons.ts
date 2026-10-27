// Compose shared frames, write 32×32 sources and pack without trimming.
// Edit the 26 redrawn faces in ability-icon-art.ts, other faces in the source
// PNGs. Run `npm run icons:build` then `npm run scrolls:build` after art edits.
import { readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { encodePng } from "./png.ts";
import { recomposeIcon } from "./ability-icon-art.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = path.join(root, "assets/atlas/icons");
const output = path.join(root, "public/graphics/atlas");
const size = 32;
const files = readdirSync(source)
    .filter((file) => file.endsWith(".png"))
    .sort();
const frames = [];
const width = files.length * size;
const data = new Uint8Array(width * size * 4);
for (const [index, file] of files.entries()) {
    const input = path.join(source, file);
    const metadata = await sharp(input).metadata();
    if (metadata.width !== size || metadata.height !== size) {
        throw new Error(`${file}: expected 32×32, got ${metadata.width}×${metadata.height}`);
    }
    const x = index * size;
    const pixels = recomposeIcon(
        path.basename(file, ".png"),
        await sharp(input).ensureAlpha().raw().toBuffer()
    );
    writeFileSync(input, encodePng({ width: size, height: size, data: pixels }));
    for (let y = 0; y < size; y++) {
        data.set(pixels.subarray(y * size * 4, (y + 1) * size * 4), (y * width + x) * 4);
    }
    frames.push({
        filename: path.basename(file, ".png"),
        frame: { x, y: 0, w: size, h: size },
        rotated: false,
        trimmed: false,
        spriteSourceSize: { x: 0, y: 0, w: size, h: size },
        sourceSize: { w: size, h: size },
        pivot: { x: 0.5, y: 0.5 },
    });
}
writeFileSync(path.join(output, "atlas-icons.png"), encodePng({ width, height: size, data }));
writeFileSync(
    path.join(output, "atlas-icons.json"),
    JSON.stringify(
        {
            frames,
            meta: {
                app: "scripts/build-ability-icons.ts",
                version: "1.0",
                image: "atlas-icons.png",
                format: "RGBA8888",
                size: { w: width, h: size },
                scale: "1",
            },
        },
        null,
        4
    ) + "\n"
);
console.log(`wrote ${frames.length} ability icons (${width}×${size})`);
