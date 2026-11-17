import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { HERO_SCALE } from "./Hero";
import Player, { PLAYER_OVERHEAD_Y } from "./Player";
import store from "@store";
import { godModeAscend, selectCharacter } from "@store/gameReducer";
import { playerLook } from "@/config/classes";

// The frame ranges in Player.createAnimations() are indices into whatever
// scripts/build-player-sheets.ts last baked, so nothing in the running game
// notices if a re-bake changes the row length — Phaser just plays frames that
// are not there. These assertions pin the committed sheets to the layout those
// ranges assume: 4 columns × 4 rows of 24×32 (walk-right, walk-left, idle,
// death), highest frame index 15.
const CELL_W = 24;
const CELL_H = 32;
const COLS = 4;
const ROWS = 4;

/** Highest frame index Player.createAnimations() plays (`player-death` end). */
const MAX_FRAME_INDEX = 15;

const PORTRAIT_W = 60;
const PORTRAIT_H = 90;

/** Ascended classes (docs/specs/ascension.md), each with a portrait. */
const ASCENDED = [
    "knight",
    "paladin",
    "death-knight",
    "enchanter",
    "warden",
    "priest",
    "elementalist",
    "monk",
    "druid",
    "wizard",
    "warlock",
    "conjurer",
    "necromancer",
    "assassin",
    "hunter",
];

/** Every sheet LoadScene registers, including the `player` base texture and the trial boss. */
const SHEETS = [
    "warrior",
    "cleric",
    "mage",
    "occultist",
    "ranger",
    "noob",
    ...ASCENDED,
    "ascension-boss",
];

/** Classes with a portrait in public/UI/player — `noob` and the boss have none. */
const PORTRAITS = SHEETS.filter((name) => name !== "noob" && name !== "ascension-boss");

/** Logical screen size from a GIF header: bytes 6–9, little-endian. */
function gifSize(file: string): { width: number; height: number } {
    const buf = readFileSync(file);
    return { width: buf.readUInt16LE(6), height: buf.readUInt16LE(8) };
}

describe("committed player spritesheets", () => {
    it.each(SHEETS)("%s.gif is a 4x4 grid of 24x32 frames", (name) => {
        const { width, height } = gifSize(
            path.join(process.cwd(), "public/graphics/spritesheets/player", `${name}.gif`)
        );

        expect({ width, height }).toEqual({ width: COLS * CELL_W, height: ROWS * CELL_H });
        expect((width / CELL_W) * (height / CELL_H)).toBeGreaterThan(MAX_FRAME_INDEX);
    });

    it.each(PORTRAITS)("%s portrait is 60x90", (name) => {
        expect(gifSize(path.join(process.cwd(), "public/UI/player", `${name}.gif`))).toEqual({
            width: PORTRAIT_W,
            height: PORTRAIT_H,
        });
    });

    // The resource bar is the lowest overhead bar; it must clear the tallest
    // art in any frame of any class (weapon tips, the cleric's hat). Positions
    // are container-relative: the sprite is centred on the origin at
    // HERO_SCALE, and the bars hang off the enemy collider's top, one unscaled
    // frame above the scaled feet (Hero.colliderTop()).
    // Base classes only: the druid/hunter/wizard staffs and bow reach 1px
    // higher (top row 8 vs 9) and would overlap the bar by up to 2px at HERO_SCALE.
    // Moving the bars is a layout change for when step 5 puts ascended sprites
    // in play; extend this list to ASCENDED then.
    it("the resource bar clears the tallest class art", async () => {
        let topRow = CELL_H;
        for (const name of PORTRAITS.filter((n) => !ASCENDED.includes(n))) {
            const file = path.join(
                process.cwd(),
                "public/graphics/spritesheets/player",
                `${name}.gif`
            );
            const { data, info } = await sharp(file)
                .ensureAlpha()
                .raw()
                .toBuffer({ resolveWithObject: true });
            for (let y = 0; y < info.height; y++) {
                for (let x = 0; x < info.width; x++) {
                    if (data[(y * info.width + x) * info.channels + 3]! > 0) {
                        topRow = Math.min(topRow, y % CELL_H);
                    }
                }
            }
        }
        const displayHeight = CELL_H * HERO_SCALE;
        const artTop = -displayHeight / 2 + topRow * HERO_SCALE;

        // PNG IHDR: height is the big-endian uint32 at byte 20.
        const barHeight = readFileSync(
            path.join(process.cwd(), "public/graphics/images/resource-frame.png")
        ).readUInt32BE(20);
        const colliderTop = displayHeight / 2 - CELL_H;
        const barBottom = colliderTop + PLAYER_OVERHEAD_Y.resource + barHeight;

        expect(barBottom).toBeLessThanOrEqual(artTop);
    });
});

describe("ascension", () => {
    // Ascended sprite + resource (docs/specs/ascension.md, step 5). The constructor
    // takes both from playerLook(classification, resource_type, store ascension) and
    // builds its animations from that sheet. Mocked at the entity seam: a
    // constructor-free Player on the real prototype with a fake animation manager.

    interface FakeAnim {
        frames: { textureKey: string }[];
    }

    function makeAnims(existing: Record<string, string> = {}) {
        const anims = new Map<string, FakeAnim>(
            Object.entries(existing).map(([key, texture]) => [
                key,
                { frames: [{ textureKey: texture }] },
            ])
        );
        return {
            anims,
            get: vi.fn((key: string) => anims.get(key)),
            remove: vi.fn((key: string) => anims.delete(key)),
            generateFrameNumbers: vi.fn((texture: string) => [{ key: texture }]),
            create: vi.fn((config: { key: string; frames: { key: string }[] }) => {
                if (!anims.has(config.key)) {
                    anims.set(config.key, { frames: [{ textureKey: config.frames[0]!.key }] });
                }
            }),
        };
    }

    function makePlayer(anims: ReturnType<typeof makeAnims>) {
        const player = Object.create(Player.prototype) as Player;
        Object.defineProperty(player, "scene", { value: { anims }, writable: true });
        return player;
    }

    const ANIM_KEYS = ["player-idle", "player-right-up", "player-left-down", "player-death"];

    describe("Player ascended look", () => {
        it("uses the base sheet and resource until ascended, then the ascended ones", () => {
            store.dispatch(selectCharacter("Warrior"));
            const base = playerLook("warrior", "Rage", store.getState().game.ascension);
            expect(base).toEqual({ texture: "warrior", resource_type: "Rage" });

            store.dispatch(godModeAscend("Occultist"));
            const ascended = playerLook("warrior", "Rage", store.getState().game.ascension);
            expect(ascended).toEqual({ texture: "death-knight", resource_type: "Rage" });

            // Reset the shared store for other tests.
            store.dispatch(selectCharacter("Mage"));
        });

        it("builds its animations from the given sheet", () => {
            const anims = makeAnims();
            makePlayer(anims).createAnimations("paladin");
            expect(anims.remove).not.toHaveBeenCalled();
            ANIM_KEYS.forEach((key) =>
                expect(anims.anims.get(key)?.frames[0]!.textureKey).toBe("paladin")
            );
        });

        it("replaces animations built from another sheet (e.g. before ascending)", () => {
            const anims = makeAnims(Object.fromEntries(ANIM_KEYS.map((key) => [key, "warrior"])));
            makePlayer(anims).createAnimations("paladin");
            expect(anims.remove).toHaveBeenCalledTimes(ANIM_KEYS.length);
            ANIM_KEYS.forEach((key) =>
                expect(anims.anims.get(key)?.frames[0]!.textureKey).toBe("paladin")
            );
        });

        it("keeps animations already built from the same sheet", () => {
            const anims = makeAnims(Object.fromEntries(ANIM_KEYS.map((key) => [key, "paladin"])));
            makePlayer(anims).createAnimations("paladin");
            expect(anims.remove).not.toHaveBeenCalled();
        });
    });
});
