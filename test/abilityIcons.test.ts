// @vitest-environment node
import { readdirSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { expect, it } from "vitest";
import atlas from "../public/graphics/atlas/atlas-icons.json";
import { SPELL_DEFS } from "../src/types/game";

const root = path.resolve(__dirname, "..");
const source = path.join(root, "assets/atlas/icons");

it("packs every 32×32 source icon losslessly and covers every ability state", async () => {
    const files = readdirSync(source).filter((file) => file.endsWith(".png"));
    expect(atlas.frames.map((frame) => `${frame.filename}.png`).sort()).toEqual(files.sort());
    const names = new Set(atlas.frames.map((frame) => frame.filename));
    for (const spell of Object.values(SPELL_DEFS)) {
        expect(names.has(spell.icon_name), spell.name).toBe(true);
        if (spell.alternate) expect(names.has(spell.alternate.icon_name)).toBe(true);
    }
    const sheet = sharp(path.join(root, "public/graphics/atlas/atlas-icons.png"));
    const metadata = await sheet.metadata();
    expect(atlas.meta.size).toEqual({ w: metadata.width, h: metadata.height });
    for (const entry of atlas.frames) {
        expect(entry.frame.w, entry.filename).toBe(32);
        expect(entry.frame.h, entry.filename).toBe(32);
        expect(entry.sourceSize).toEqual({ w: 32, h: 32 });
        expect(entry.spriteSourceSize).toEqual({ x: 0, y: 0, w: 32, h: 32 });
        expect(entry.trimmed).toBe(false);
        const original = sharp(path.join(source, `${entry.filename}.png`));
        const dimensions = await original.metadata();
        expect([dimensions.width, dimensions.height], entry.filename).toEqual([32, 32]);
        const pixels = await original.ensureAlpha().raw().toBuffer();
        const rgba = (x: number, y: number) => [
            ...pixels.subarray((y * 32 + x) * 4, (y * 32 + x) * 4 + 4),
        ];
        for (let y = 0; y < 32; y++)
            for (let x = 0; x < 32; x++) {
                const corner = (x < 2 || x >= 30) && (y < 2 || y >= 30);
                const edge = x < 2 || x >= 30 || y < 2 || y >= 30;
                if (corner) expect(rgba(x, y)[3], `${entry.filename}: transparent corner`).toBe(0);
                else if (edge)
                    expect(rgba(x, y), `${entry.filename}: 2px outline`).toEqual([20, 12, 28, 255]);
                if (x >= 28 && x < 30 && y >= 2 && y < 26) {
                    expect(rgba(x, y), `${entry.filename}: coloured bevel`).toEqual([
                        ...rgba(26, y)
                            .slice(0, 3)
                            .map((v) => Math.floor(v * 0.55)),
                        255,
                    ]);
                }
            }
        // Transparent corners are part of the frame, but no entire outer edge
        // may be empty: a padded narrow drawing is not a 32×32 icon.
        const positions = Array.from({ length: 32 }, (_, i) => i);
        for (const edge of [
            positions.map((x) => x * 4),
            positions.map((x) => (31 * 32 + x) * 4),
            positions.map((y) => y * 32 * 4),
            positions.map((y) => (y * 32 + 31) * 4),
        ]) {
            expect(
                edge.some((offset) => pixels[offset + 3]! > 0),
                entry.filename
            ).toBe(true);
        }
        const { x, y, w, h } = entry.frame;
        const packed = await sheet
            .clone()
            .extract({ left: x, top: y, width: w, height: h })
            .ensureAlpha()
            .raw()
            .toBuffer();
        expect(packed.equals(pixels), entry.filename).toBe(true);
    }
});

it("uses identical bottom four pixels above the outline on every ability", async () => {
    const strips = await Promise.all(
        atlas.frames.map(async (entry) => {
            return sharp(path.join(source, `${entry.filename}.png`))
                .extract({ left: 0, top: 26, width: 32, height: 4 })
                .ensureAlpha()
                .raw()
                .toBuffer();
        })
    );
    for (const strip of strips) expect(strip.equals(strips[0]!)).toBe(true);
    // The common detail includes the light bar, rather than an empty/black base.
    expect(strips[0]!.includes(Buffer.from([222, 238, 214, 255]))).toBe(true);
});
