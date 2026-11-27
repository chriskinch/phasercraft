// Passive scroll sprites (#893, spec: docs/specs/passives.md → Passive scroll sprite).
//
// Pure, engine-free pixel logic for the passive scroll ("sealed charter"): the 15 × 15
// inventory sprite drawn at 3× and the 16 × 16 world drop, one per tier. The sheet
// stays parchment (the spell scroll's L1 palette); the tier shows only in the ribbon
// and the wax seal, in the gear rarity colours. No glyph: which passive a scroll holds
// is in its tooltip. `scripts/build-scroll-icons.ts` writes the files; the committed
// PNGs are checked against this module by `passiveScrollSprites.test.ts`.
//
// No Phaser, no DOM, no Node built-ins: imported with an explicit `.ts` extension by
// the Node build script (type stripping), so keep it to erasable TypeScript.
import {
    blitCells,
    hexToRgb,
    SCROLL_FRAME,
    SCROLL_PALETTES,
    SCROLL_SCALE,
} from "./scrollSprites.ts";
import type { PixelGrid, RGB, RgbaImage } from "./scrollSprites.ts";

/** Same order as PASSIVE_TIERS (src/types/game.ts); the test keeps them in step. */
export const CHARTER_TIERS = ["common", "fine", "rare", "epic", "legendary"] as const;
export type CharterTier = (typeof CHARTER_TIERS)[number];

// The sealed charter: a folded sheet with a dog-ear, a ribbon band, a wax seal with
// a stamped ring, and two pendant ribbon tails. "." is transparent.
//   O outline · P page · p page shade · q page highlight · c dog-ear flap
//   R ribbon · r ribbon shade · d seal edge · S seal · h seal highlight
//   s stamped ring · T stamp centre
export const CHARTER_ART: readonly string[] = [
    "...............",
    ".OOOOOOOOOOO...",
    ".OqqqqqqqqqcO..",
    ".OqPPPPPPPPccO.",
    ".OqPPPdddPPPpO.",
    "ORRRRdhhSdRRRRO",
    "OrrrdhSsSSdrrrO",
    ".OqPdSsTsSdPpO.",
    ".OqPdSSsSsdPpO.",
    ".OqPPdSssdPPpO.",
    ".OqPPPdddPPPpO.",
    ".OOOOOrRrOOOOO.",
    "......rRr......",
    ".....rR.Rr.....",
    ".....r...r.....",
];

interface SealPalette {
    /** Ribbon. */
    R: string;
    /** Ribbon shade. */
    r: string;
    /** Seal. */
    S: string;
    /** Seal highlight (also the stamp centre). */
    h: string;
    /** Stamped ring. */
    s: string;
    /** Seal edge, dark. */
    d: string;
}

/** Ribbon + seal per tier; R and S are the gear rarity colour (RARITY_COLOR). */
export const CHARTER_SEALS: Record<CharterTier, SealPalette> = {
    common: { R: "#bbbbbb", r: "#85858f", S: "#bbbbbb", h: "#ececf2", s: "#77777f", d: "#2e2e36" },
    fine: { R: "#00dd00", r: "#00961a", S: "#00dd00", h: "#a6ff94", s: "#008a1c", d: "#0d3214" },
    rare: { R: "#0077ff", r: "#0050b4", S: "#0077ff", h: "#86c4ff", s: "#0046a0", d: "#0b1b40" },
    epic: { R: "#9900ff", r: "#6400b0", S: "#9900ff", h: "#d596ff", s: "#5a00a0", d: "#260642" },
    legendary: {
        R: "#ff9900",
        r: "#c46a00",
        S: "#ff9900",
        h: "#ffd98a",
        s: "#b45c00",
        d: "#3e1a06",
    },
};

/** Legendary only: the page highlight becomes a 1 px gold edge, plus a twinkle. */
export const LEGENDARY_GOLD = "#ffcf3a";
export const LEGENDARY_TWINKLE = "#ffffff";
/** The twinkle pixel, just off the dog-ear (row, column). */
export const TWINKLE_AT = [0, 13] as const;

/** The 15 × 15 charter cells for a tier. */
export const composeCharterCells = (tier: CharterTier): PixelGrid => {
    const parchment = SCROLL_PALETTES[1];
    const seal = CHARTER_SEALS[tier];
    const legendary = tier === "legendary";
    const pal: Record<string, string> = {
        O: parchment.O,
        P: parchment.P,
        p: parchment.p,
        q: legendary ? LEGENDARY_GOLD : parchment.q,
        c: parchment.s,
        ...seal,
        T: seal.h,
    };
    const cells: PixelGrid = CHARTER_ART.map((row) =>
        [...row].map((ch): RGB | null => (ch === "." ? null : hexToRgb(pal[ch]!)))
    );
    if (legendary) cells[TWINKLE_AT[0]]![TWINKLE_AT[1]] = hexToRgb(LEGENDARY_TWINKLE);
    return cells;
};

// ---------------------------------------------------------------------------
// Atlas: one 45 px frame per tier in a single row, 2 px transparent gutter, the same
// layout rules as the spell scroll atlas.

export const PASSIVE_ATLAS_IMAGE = "passive-scrolls.png";
export const PASSIVE_ATLAS_GUTTER = 2;

export const passiveFrameKey = (tier: CharterTier): string => `passive_${tier}`;

/** Left edge of a tier's frame in the atlas. */
export const passiveFrameX = (tier: CharterTier): number =>
    CHARTER_TIERS.indexOf(tier) * (SCROLL_FRAME + PASSIVE_ATLAS_GUTTER);

interface AtlasRect {
    x: number;
    y: number;
    w: number;
    h: number;
}

export interface PassiveAtlasJson {
    frames: Record<
        string,
        {
            frame: AtlasRect;
            rotated: false;
            trimmed: false;
            spriteSourceSize: AtlasRect;
            sourceSize: { w: number; h: number };
        }
    >;
    meta: {
        app: string;
        image: string;
        format: "RGBA8888";
        size: { w: number; h: number };
        scale: "1";
    };
}

/** The passive scroll atlas. Deterministic: same inputs, byte-identical output. */
export const buildPassiveScrollAtlas = (): { image: RgbaImage; json: PassiveAtlasJson } => {
    const width =
        CHARTER_TIERS.length * (SCROLL_FRAME + PASSIVE_ATLAS_GUTTER) - PASSIVE_ATLAS_GUTTER;
    const height = SCROLL_FRAME;
    const image: RgbaImage = { width, height, data: new Uint8Array(width * height * 4) };
    const frames: PassiveAtlasJson["frames"] = {};
    for (const tier of CHARTER_TIERS) {
        const x = passiveFrameX(tier);
        blitCells(image, composeCharterCells(tier), x, 0, SCROLL_SCALE);
        frames[passiveFrameKey(tier)] = {
            frame: { x, y: 0, w: SCROLL_FRAME, h: SCROLL_FRAME },
            rotated: false,
            trimmed: false,
            spriteSourceSize: { x: 0, y: 0, w: SCROLL_FRAME, h: SCROLL_FRAME },
            sourceSize: { w: SCROLL_FRAME, h: SCROLL_FRAME },
        };
    }
    return {
        image,
        json: {
            frames,
            meta: {
                app: "scripts/build-scroll-icons.ts",
                image: PASSIVE_ATLAS_IMAGE,
                format: "RGBA8888",
                size: { w: width, h: height },
                scale: "1",
            },
        },
    };
};

// ---------------------------------------------------------------------------
// World drop: a 16 × 16 charter at one art px per world px, outlined in the loot
// pack's near-black like the spell scroll drop, ribbon and seal tinted by tier so a
// legendary drop stands out on the floor.
//   O outline · W page edge · P page · s writing / page shade · k dog-ear
//   e page right edge · R ribbon · r ribbon shade · S seal · h seal highlight
//   d seal shade

export const PASSIVE_DROP_SIZE = 16;
export const passiveDropImage = (tier: CharterTier): string => `passive-drop-${tier}.png`;

export const PASSIVE_DROP_ART: readonly string[] = [
    "................",
    "................",
    ".OOOOOOOOOOOO...",
    ".OWWWWWWWWWWkO..",
    ".OWPPPPPPPPPkkO.",
    ".OWPsssssPPPPeO.",
    "ORRRRRhSSRRRRRRO",
    "OrrrrhSSSSrrreeO",
    ".OWPPSSSSdPPPeO.",
    ".OWPPPddddPPPeO.",
    ".OWPsssssPPPPeO.",
    ".OWPPPPPPPPPPeO.",
    ".OOOOOOOrRrOOOO.",
    "........rRr.....",
    ".......rR.Rr....",
    ".......r...r....",
];

/** The world-drop cells for a tier. Legendary gilds the page edge. */
export const composePassiveDropCells = (tier: CharterTier): PixelGrid => {
    const seal = CHARTER_SEALS[tier];
    const pal: Record<string, string> = {
        O: "#151515",
        W: tier === "legendary" ? LEGENDARY_GOLD : "#ffeecc",
        P: "#fef3c0",
        s: "#c7b08b",
        k: "#c7b08b",
        e: "#c7b08b",
        R: seal.R,
        r: seal.r,
        S: seal.S,
        h: seal.h,
        d: seal.s,
    };
    return PASSIVE_DROP_ART.map((row) =>
        [...row].map((ch): RGB | null => (ch === "." ? null : hexToRgb(pal[ch]!)))
    );
};

/** A tier's world-drop sprite at 1×. */
export const buildPassiveDrop = (tier: CharterTier): RgbaImage => {
    const image: RgbaImage = {
        width: PASSIVE_DROP_SIZE,
        height: PASSIVE_DROP_SIZE,
        data: new Uint8Array(PASSIVE_DROP_SIZE * PASSIVE_DROP_SIZE * 4),
    };
    blitCells(image, composePassiveDropCells(tier), 0, 0, 1);
    return image;
};

// ---------------------------------------------------------------------------
// The gold sparkle pip on a Scrolls-tab tile holding a passive not yet learned.
// 9 × 9 at 1×; the tile draws it at 2×.

export const NEW_PIP_IMAGE = "passive-pip-new.png";

export const NEW_PIP_ART = {
    colours: { K: "#5a3a00", Y: "#ffd84a", W: "#fffbe0" } as Record<string, string>,
    rows: [
        "....K....",
        "...KYK...",
        "...KYK...",
        ".KKYWYKK.",
        "KYYWWWYYK",
        ".KKYWYKK.",
        "...KYK...",
        "...KYK...",
        "....K....",
    ] as readonly string[],
};

export const buildNewPip = (): RgbaImage => {
    const size = NEW_PIP_ART.rows.length;
    const image: RgbaImage = { width: size, height: size, data: new Uint8Array(size * size * 4) };
    const cells = NEW_PIP_ART.rows.map((row) =>
        [...row].map((ch): RGB | null => (ch === "." ? null : hexToRgb(NEW_PIP_ART.colours[ch]!)))
    );
    blitCells(image, cells, 0, 0, 1);
    return image;
};
