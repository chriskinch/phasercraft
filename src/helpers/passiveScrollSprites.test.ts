// @vitest-environment node
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { PASSIVE_TIERS } from "@/types/game";
import { RARITY_COLOR } from "@/lib/lootRarity";
import { hexToRgb, SCROLL_FRAME, SCROLL_PALETTES, SCROLL_SIZE } from "./scrollSprites";
import type { PixelGrid, RgbaImage } from "./scrollSprites";
import {
    buildNewPip,
    buildPassiveDrop,
    buildPassiveScrollAtlas,
    CHARTER_ART,
    CHARTER_SEALS,
    CHARTER_TIERS,
    composeCharterCells,
    composePassiveDropCells,
    LEGENDARY_GOLD,
    NEW_PIP_IMAGE,
    PASSIVE_ATLAS_IMAGE,
    PASSIVE_DROP_ART,
    PASSIVE_DROP_SIZE,
    passiveDropImage,
    passiveFrameKey,
    passiveFrameX,
    TWINKLE_AT,
    type CharterTier,
    type PassiveAtlasJson,
} from "./passiveScrollSprites";

const ROOT = path.resolve(__dirname, "../..");
const ATLAS_DIR = path.join(ROOT, "public/graphics/atlas");
const IMAGES_DIR = path.join(ROOT, "public/graphics/images");

const decode = async (file: string): Promise<RgbaImage> => {
    const { data, info } = await sharp(file)
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
    return { width: info.width, height: info.height, data: new Uint8Array(data) };
};

// Gear rarity colour per passive tier (fine is the loot palette's "uncommon").
const TIER_COLOR: Record<CharterTier, string> = {
    common: RARITY_COLOR.common,
    fine: RARITY_COLOR.uncommon,
    rare: RARITY_COLOR.rare,
    epic: RARITY_COLOR.epic,
    legendary: RARITY_COLOR.legendary,
};

const colours = (cells: PixelGrid): Set<string> =>
    new Set(cells.flat().flatMap((c) => (c ? [c.join(",")] : [])));
const rgb = (hex: string): string => hexToRgb(hex).join(",");

describe("charter art", () => {
    it("covers every passive tier, in order", () => {
        expect([...CHARTER_TIERS]).toEqual([...PASSIVE_TIERS]);
    });

    it("is 15 × 15 and every cell has a colour at every tier", () => {
        expect(CHARTER_ART).toHaveLength(SCROLL_SIZE);
        for (const row of CHARTER_ART) expect(row).toHaveLength(SCROLL_SIZE);
        for (const tier of CHARTER_TIERS) {
            const cells = composeCharterCells(tier);
            const twinkle = (y: number, x: number) =>
                tier === "legendary" && y === TWINKLE_AT[0] && x === TWINKLE_AT[1];
            CHARTER_ART.forEach((row, y) =>
                [...row].forEach((ch, x) =>
                    expect(!!cells[y]![x]).toBe(ch !== "." || twinkle(y, x))
                )
            );
        }
    });

    it("tints only the ribbon and seal, in the gear rarity colour", () => {
        const parchment = rgb(SCROLL_PALETTES[1].P);
        for (const tier of CHARTER_TIERS) {
            expect(CHARTER_SEALS[tier].R).toBe(TIER_COLOR[tier]);
            expect(CHARTER_SEALS[tier].S).toBe(TIER_COLOR[tier]);
            const cells = composeCharterCells(tier);
            expect(colours(cells).has(parchment)).toBe(true);
            // Ribbon band row.
            expect(cells[5]![1]!.join(",")).toBe(rgb(TIER_COLOR[tier]));
        }
    });

    it("gilds the legendary edge and adds a twinkle; no other tier has gold", () => {
        for (const tier of CHARTER_TIERS) {
            const cells = composeCharterCells(tier);
            const gold = colours(cells).has(rgb(LEGENDARY_GOLD));
            expect(gold).toBe(tier === "legendary");
        }
        const legendary = composeCharterCells("legendary");
        expect(legendary[TWINKLE_AT[0]]![TWINKLE_AT[1]]).toEqual([255, 255, 255]);
    });
});

describe("committed atlas (public/graphics/atlas/passive-scrolls.*)", () => {
    const json = JSON.parse(
        readFileSync(path.join(ATLAS_DIR, "passive-scrolls.json"), "utf8")
    ) as PassiveAtlasJson;

    it("has a 45 × 45 frame per tier where passiveFrameX puts it", () => {
        expect(json.meta.image).toBe(PASSIVE_ATLAS_IMAGE);
        for (const tier of CHARTER_TIERS) {
            expect(json.frames[passiveFrameKey(tier)]!.frame).toEqual({
                x: passiveFrameX(tier),
                y: 0,
                w: SCROLL_FRAME,
                h: SCROLL_FRAME,
            });
        }
        expect(Object.keys(json.frames)).toHaveLength(CHARTER_TIERS.length);
    });

    it("is up to date with the generator (run `npm run scrolls:build`)", async () => {
        const built = buildPassiveScrollAtlas();
        expect(json).toEqual(built.json);
        const png = await decode(path.join(ATLAS_DIR, PASSIVE_ATLAS_IMAGE));
        expect([png.width, png.height]).toEqual([built.image.width, built.image.height]);
        expect(Buffer.from(png.data).equals(Buffer.from(built.image.data))).toBe(true);
    });
});

describe("world drops (public/graphics/images/passive-drop-<tier>.png)", () => {
    it("are 16 × 16 with the seal and ribbon in the tier colour", () => {
        expect(PASSIVE_DROP_ART).toHaveLength(PASSIVE_DROP_SIZE);
        for (const row of PASSIVE_DROP_ART) expect(row).toHaveLength(PASSIVE_DROP_SIZE);
        for (const tier of CHARTER_TIERS) {
            const cells = composePassiveDropCells(tier);
            expect(cells[6]![1]!.join(",")).toBe(rgb(TIER_COLOR[tier]));
        }
    });

    it.each(CHARTER_TIERS)("%s is up to date with the generator", async (tier) => {
        const built = buildPassiveDrop(tier);
        const png = await decode(path.join(IMAGES_DIR, passiveDropImage(tier)));
        expect([png.width, png.height]).toEqual([built.width, built.height]);
        expect(Buffer.from(png.data).equals(Buffer.from(built.data))).toBe(true);
    });
});

describe("new pip (public/graphics/images/passive-pip-new.png)", () => {
    it("is up to date with the generator", async () => {
        const built = buildNewPip();
        const png = await decode(path.join(IMAGES_DIR, NEW_PIP_IMAGE));
        expect([png.width, png.height]).toEqual([9, 9]);
        expect(Buffer.from(png.data).equals(Buffer.from(built.data))).toBe(true);
    });
});
