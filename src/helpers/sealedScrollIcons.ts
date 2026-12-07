// Sealed scroll inventory sprites (scroll discovery, #1062; spec:
// docs/specs/scroll-discovery.md → Visual).
//
// Pure, engine-free pixel logic for the Scrolls-tab / Arcanum → Unseal icon: the L1
// spell scroll (SCROLL_ART, parchment) with a wax seal on the page in the school's
// SchoolBadge colour instead of a spell glyph, one 15 × 15 sprite per base school
// drawn at 3×. `scripts/build-scroll-icons.ts` writes the atlas; the committed PNG is
// checked against this module by `sealedScrollIcons.test.ts`.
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

/** Same order as BASE_SCHOOLS (src/config/classes.ts); the test keeps them in step. */
export const SEALED_ICON_SCHOOLS = ["arcane", "fire", "light", "frost", "earth", "dark"] as const;
export type SealedIconSchool = (typeof SEALED_ICON_SCHOOLS)[number];

// SCROLL_ART with a 5 × 5 wax seal centred on the page. Scroll keys as SCROLL_ART;
// seal keys: d seal edge · S seal (school colour) · o seal highlight.
export const SEALED_ICON_ART: readonly string[] = [
    "..OOOOOOOOOOOO.",
    ".OhhhhhhhhhhOcO",
    ".OssssssssssOkO",
    "..OOOOOOOOOOOO.",
    "..OqppppppppO..",
    "..OqPPdddPPpO..",
    "..OqPdoSSdPpO..",
    "..OqPdSSSdPPpO.",
    "..OqPdSSSdPPpO.",
    "..OqPPdddPPPpO.",
    "..OqPPPPPPPPpO.",
    ".OOOOOOOOOOOO..",
    "OhhhhhhhhhhOcO.",
    "OssssssssssOkO.",
    ".OOOOOOOOOOOO..",
];

interface SealColours {
    /** Seal: the SchoolBadge colour (SCHOOL_COLORS). */
    S: string;
    /** Seal edge. */
    d: string;
    /** Seal highlight. */
    o: string;
}

/** The wax seal per school; S is the SchoolBadge colour (SCHOOL_COLORS). */
export const SEALED_ICON_COLOURS: Record<SealedIconSchool, SealColours> = {
    arcane: { S: "#6d28d9", d: "#3b0f80", o: "#a78bfa" },
    fire: { S: "#c2410c", d: "#7c2d12", o: "#fb923c" },
    light: { S: "#a16207", d: "#5c3a04", o: "#facc15" },
    frost: { S: "#0369a1", d: "#0c3d5e", o: "#38bdf8" },
    earth: { S: "#4d7c0f", d: "#2a4708", o: "#a3e635" },
    dark: { S: "#374151", d: "#111827", o: "#9ca3af" },
};

/** The 15 × 15 sealed scroll cells for a school. */
export const composeSealedIconCells = (school: SealedIconSchool): PixelGrid => {
    const pal: Record<string, string> = { ...SCROLL_PALETTES[1], ...SEALED_ICON_COLOURS[school] };
    return SEALED_ICON_ART.map((row) =>
        [...row].map((ch): RGB | null => (ch === "." ? null : hexToRgb(pal[ch]!)))
    );
};

// ---------------------------------------------------------------------------
// Atlas: one 45 px frame per school in a single row, 2 px transparent gutter, the
// same layout as the passive scroll atlas.

export const SEALED_ATLAS_IMAGE = "sealed-scrolls.png";
export const SEALED_ATLAS_GUTTER = 2;

export const sealedFrameKey = (school: SealedIconSchool): string => `sealed_${school}`;

/** Left edge of a school's frame in the atlas. */
export const sealedFrameX = (school: SealedIconSchool): number =>
    SEALED_ICON_SCHOOLS.indexOf(school) * (SCROLL_FRAME + SEALED_ATLAS_GUTTER);

/** The sealed scroll atlas. Deterministic: same inputs, byte-identical output. */
export const buildSealedScrollAtlas = (): RgbaImage => {
    const width =
        SEALED_ICON_SCHOOLS.length * (SCROLL_FRAME + SEALED_ATLAS_GUTTER) - SEALED_ATLAS_GUTTER;
    const height = SCROLL_FRAME;
    const image: RgbaImage = { width, height, data: new Uint8Array(width * height * 4) };
    for (const school of SEALED_ICON_SCHOOLS) {
        blitCells(image, composeSealedIconCells(school), sealedFrameX(school), 0, SCROLL_SCALE);
    }
    return image;
};
