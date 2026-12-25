// @vitest-environment node
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import atlas from "../../public/graphics/atlas/atlas-bestiary.json";
import legacyAtlas from "../../public/graphics/atlas/atlas-enemy.json";
import sheets from "./bestiarySheets.json";
import { animationKeys } from "@entities/Enemy/animationKeys";
import {
    BESTIARY_CREATURES,
    BESTIARY_EXTRAS,
    BESTIARY_FRAME_HEIGHT,
    BESTIARY_FRAME_WIDTH,
    bestiaryAnimations,
    bestiaryExtraKey,
} from "./bestiaryAnimations";

// scripts/build-enemy-sheets.ts bakes the atlas and the manifest together; these
// pin the committed pair to each other so a re-bake that changes the layout
// fails here instead of playing frames the sheet does not have.

const ROSTER = [
    "fungant",
    "gnome",
    "boar",
    "fairy",
    "fairy-queen",
    "fungiant",
    "golem",
    "ogre",
    "bandit",
    "orc",
    "bog-horror",
    "devil",
    "dinosaur",
    "frost-ninja",
    "gel-slime",
    "troll",
    "hexer",
    "bonecaller",
    "thief",
    // Biome bosses (#1156).
    "thornmane",
    "dune-wyrm",
    "winter-king",
];

const ROWS = 7;

// The one-shots each source sheet has (#621: spawn/attack/cast where present).
const EXTRAS: Record<string, string[]> = {
    fungant: ["spawn"],
    fungiant: ["spawn"],
    bandit: ["spawn"],
    devil: ["spawn"],
    dinosaur: ["attack"],
    "gel-slime": ["spawn", "attack"],
    "bog-horror": ["spawn", "cast"],
    "frost-ninja": ["spawn", "cast"],
};
const SHEET_W = sheets.columns * BESTIARY_FRAME_WIDTH;
const SHEET_H = ROWS * BESTIARY_FRAME_HEIGHT;

const atlasPng = path.join(process.cwd(), "public/graphics/atlas/atlas-bestiary.png");

describe("bestiary sheets", () => {
    it("bakes the whole #620 roster into the player's 24x32 cell", () => {
        expect([...BESTIARY_CREATURES].sort()).toEqual([...ROSTER].sort());
        expect({ w: BESTIARY_FRAME_WIDTH, h: BESTIARY_FRAME_HEIGHT }).toEqual({ w: 24, h: 32 });
    });

    // Bestiary species join config/enemies/ as each biome wave ships (#631), but
    // must never reuse a legacy creature's id: both register `${id}-*` anims.
    it("keeps clear of the legacy enemy atlas's creatures", () => {
        const legacy = legacyAtlas.textures.flatMap((t) => t.frames.map((f) => f.filename));
        for (const id of BESTIARY_CREATURES) expect(legacy).not.toContain(id);
    });

    it("has one atlas frame per creature, sized to its sheet", () => {
        expect(atlas.frames.map((f) => f.filename).sort()).toEqual([...ROSTER].sort());
        for (const { frame } of atlas.frames) {
            expect({ w: frame.w, h: frame.h }).toEqual({ w: SHEET_W, h: SHEET_H });
        }
    });

    it("matches the atlas image to the size its JSON declares", () => {
        const buf = readFileSync(atlasPng);
        // PNG IHDR: width and height, big-endian, at bytes 16 and 20.
        expect({ w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) }).toEqual(atlas.meta.size);
    });

    it.each(ROSTER)(
        "%s registers the keys Enemy plays and its one-shots, inside its sheet",
        (id) => {
            const keys = animationKeys(id);
            const anims = bestiaryAnimations(id as (typeof BESTIARY_CREATURES)[number]);
            const extras = EXTRAS[id] ?? [];

            expect(anims.map((a) => a.key)).toEqual([
                keys.walkRight,
                keys.walkLeft,
                keys.idle,
                keys.death,
                ...extras.map((extra) =>
                    bestiaryExtraKey(id, extra as (typeof BESTIARY_EXTRAS)[number])
                ),
            ]);
            const rows = [
                0,
                1,
                2,
                3,
                ...extras.map((e) => 4 + BESTIARY_EXTRAS.indexOf(e as never)),
            ];
            anims.forEach(({ frames }, i) => {
                expect(frames.start).toBe(rows[i]! * sheets.columns);
                expect(frames.end).toBeGreaterThanOrEqual(frames.start);
                expect(frames.end).toBeLessThan((rows[i]! + 1) * sheets.columns);
            });
            expect(anims.map((a) => a.repeat)).toEqual([-1, -1, -1, 0, ...extras.map(() => 0)]);
        }
    );

    it("draws something in every frame an animation plays", async () => {
        const { data, info } = await sharp(atlasPng)
            .ensureAlpha()
            .raw()
            .toBuffer({ resolveWithObject: true });

        const opaque = (x0: number, y0: number): boolean => {
            for (let y = y0; y < y0 + BESTIARY_FRAME_HEIGHT; y++) {
                for (let x = x0; x < x0 + BESTIARY_FRAME_WIDTH; x++) {
                    if (data[(y * info.width + x) * 4 + 3]! > 0) return true;
                }
            }
            return false;
        };

        for (const { filename, frame } of atlas.frames) {
            const id = filename as (typeof BESTIARY_CREATURES)[number];
            for (const { key, frames } of bestiaryAnimations(id)) {
                for (let i = frames.start; i <= frames.end; i++) {
                    const x = frame.x + (i % sheets.columns) * BESTIARY_FRAME_WIDTH;
                    const y = frame.y + Math.floor(i / sheets.columns) * BESTIARY_FRAME_HEIGHT;
                    expect(opaque(x, y), `${key} frame ${i}`).toBe(true);
                }
            }
        }
    });

    it("mirrors walk-right into walk-left", async () => {
        const { data, info } = await sharp(atlasPng)
            .ensureAlpha()
            .raw()
            .toBuffer({ resolveWithObject: true });
        const px = (x: number, y: number) => data.readUInt32BE((y * info.width + x) * 4);

        for (const { frame } of atlas.frames) {
            for (let y = 0; y < BESTIARY_FRAME_HEIGHT; y++) {
                for (let x = 0; x < BESTIARY_FRAME_WIDTH; x++) {
                    const right = px(frame.x + x, frame.y + y);
                    const left = px(
                        frame.x + BESTIARY_FRAME_WIDTH - 1 - x,
                        frame.y + BESTIARY_FRAME_HEIGHT + y
                    );
                    expect(left).toBe(right);
                }
            }
        }
    });
});
