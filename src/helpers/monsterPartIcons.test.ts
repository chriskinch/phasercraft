import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { MONSTER_PART_TYPES } from "@/types/game";
import {
    buildPartIcon,
    ICON_SIZE,
    OUTLINE,
    PART_ICON_RECIPES,
    placeFrames,
    type AtlasFrame,
} from "./monsterPartIcons";
import type { RgbaImage } from "./scrollSprites";

const ROOT = path.resolve(__dirname, "../..");
const RAVEN_DIR = path.join(
    ROOT,
    "assets/atlas/Raven Fantasy - Pixel Art RPG Icons - Starter Pack/16x16"
);

const decode = async (file: string): Promise<RgbaImage> => {
    const { data, info } = await sharp(file)
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
    return { width: info.width, height: info.height, data: new Uint8Array(data) };
};

const blank = (): RgbaImage => ({
    width: ICON_SIZE,
    height: ICON_SIZE,
    data: new Uint8Array(ICON_SIZE * ICON_SIZE * 4),
});

const px = (img: RgbaImage, x: number, y: number) =>
    Array.from(img.data.subarray((y * img.width + x) * 4, (y * img.width + x) * 4 + 4));

const frame = (filename: string, x: number, y: number): AtlasFrame => ({
    filename,
    frame: { x, y, w: 16, h: 16 },
    rotated: false,
    trimmed: false,
    spriteSourceSize: { x: 0, y: 0, w: 16, h: 16 },
    sourceSize: { w: 16, h: 16 },
});

describe("buildPartIcon", () => {
    it("flips, remaps non-outline colours onto the ramp by luminance, and overlays", () => {
        const src = blank();
        src.data.set([0x2e, 0x22, 0x2f, 255], 0); // outline at (0,0)
        src.data.set([10, 10, 10, 255], 4); // dark at (1,0)
        src.data.set([200, 200, 200, 255], 8); // light at (2,0)
        const out = buildPartIcon(src, {
            src: 1,
            flipY: true,
            ramp: ["#ff0000", "#00ff00"],
            overlay: [[5, 5, "#0000ff"]],
        });
        expect(px(out, 0, 15)).toEqual([0x2e, 0x22, 0x2f, 255]); // outline kept
        expect(px(out, 1, 15)).toEqual([255, 0, 0, 255]);
        expect(px(out, 2, 15)).toEqual([0, 255, 0, 255]);
        expect(px(out, 1, 0)[3]).toBe(0);
        expect(px(out, 5, 5)).toEqual([0, 0, 255, 255]);
    });

    it("draws hand-drawn art with no source, leaving '.' transparent", () => {
        const out = buildPartIcon(null, { art: { rows: [".X"], colours: { X: OUTLINE } } });
        expect(px(out, 0, 0)[3]).toBe(0);
        expect(px(out, 1, 0)).toEqual([0x2e, 0x22, 0x2f, 255]);
    });

    it("rejects an undefined art colour and a missing source", () => {
        expect(() => buildPartIcon(null, { art: { rows: ["?"], colours: {} } })).toThrow();
        expect(() => buildPartIcon(null, { src: 3 })).toThrow();
    });
});

describe("placeFrames", () => {
    const frames = [frame("a", 0, 0), frame("b", 16, 0)];

    it("appends new frames after the last cell, wrapping rows, without moving old ones", () => {
        const out = placeFrames(frames, ["c", "d"], 48, 32);
        expect(out.slice(0, 2)).toEqual(frames);
        expect(out[2].frame).toMatchObject({ x: 32, y: 0 });
        expect(out[3].frame).toMatchObject({ x: 0, y: 16 });
    });

    it("is idempotent: existing names keep their slot", () => {
        const once = placeFrames(frames, ["c"], 48, 32);
        expect(placeFrames(once, ["c"], 48, 32)).toEqual(once);
    });

    it("throws when the atlas is full", () => {
        expect(() => placeFrames(frames, ["c", "d"], 48, 16)).toThrow(/no atlas room/);
    });
});

describe("PART_ICON_RECIPES", () => {
    it("covers exactly the monster parts", () => {
        expect(Object.keys(PART_ICON_RECIPES).sort()).toEqual([...MONSTER_PART_TYPES].sort());
    });

    it("reproduces the committed loot icons and atlas frames (npm run parts:build)", async () => {
        const atlasJson = JSON.parse(
            readFileSync(path.join(ROOT, "public/graphics/atlas/crafting.json"), "utf8")
        ) as { frames: AtlasFrame[] };
        const atlas = await decode(path.join(ROOT, "public/graphics/atlas/crafting.png"));
        const seen = new Set<string>();
        for (const [name, recipe] of Object.entries(PART_ICON_RECIPES)) {
            const source =
                recipe.src === undefined
                    ? null
                    : await decode(path.join(RAVEN_DIR, `${recipe.src}.png`));
            const icon = buildPartIcon(source, recipe);
            const committed = await decode(
                path.join(ROOT, `public/graphics/images/loot/crafting/${name}.png`)
            );
            expect(Buffer.from(committed.data).equals(Buffer.from(icon.data)), name).toBe(true);

            const { frame: f } = atlasJson.frames.find((e) => e.filename === name)!;
            for (let y = 0; y < ICON_SIZE; y++) {
                for (let x = 0; x < ICON_SIZE; x++) {
                    expect(px(atlas, f.x + x, f.y + y)).toEqual(px(icon, x, y));
                }
            }
            // Distinct icons: no two parts bake to the same pixels.
            const key = Buffer.from(icon.data).toString("base64");
            expect(seen.has(key), name).toBe(false);
            seen.add(key);
        }
    });
});
