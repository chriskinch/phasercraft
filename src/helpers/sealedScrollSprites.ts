// Sealed scroll sprites (scroll discovery, #1061; spec: docs/specs/scroll-discovery.md).
//
// Pure, engine-free pixel logic for the sealed scroll world drop: the spell scroll
// drop (#385) with a bigger wax seal in the school's colour, one 16 × 16 sprite per
// base school. `scripts/build-scroll-icons.ts` writes the files; the committed PNGs are
// checked against this module by `sealedScrollSprites.test.ts`.
//
// No Phaser, no DOM, no Node built-ins: imported with an explicit `.ts` extension by
// the Node build script (type stripping), so keep it to erasable TypeScript.
import { blitCells, DROP_ART, DROP_SIZE, overrideToGrid } from "./scrollSprites.ts";
import type { RgbaImage } from "./scrollSprites.ts";

/** Same order as BASE_SCHOOLS (src/config/classes.ts); the test keeps them in step. */
export const SEAL_SCHOOLS = ["arcane", "fire", "light", "frost", "earth", "dark"] as const;
export type SealSchool = (typeof SEAL_SCHOOLS)[number];

interface SealColours {
    /** Wax seal: the school colour (SCHOOL_COLORS). */
    R: string;
    /** Seal shade. */
    d: string;
    /** Seal highlight. */
    o: string;
}

/** The wax seal per school; R is the SchoolBadge colour (SCHOOL_COLORS). */
export const SEAL_COLOURS: Record<SealSchool, SealColours> = {
    arcane: { R: "#6d28d9", d: "#3b0f80", o: "#a78bfa" },
    fire: { R: "#c2410c", d: "#7c2d12", o: "#fb923c" },
    light: { R: "#a16207", d: "#5c3a04", o: "#facc15" },
    frost: { R: "#0369a1", d: "#0c3d5e", o: "#38bdf8" },
    earth: { R: "#4d7c0f", d: "#2a4708", o: "#a3e635" },
    dark: { R: "#374151", d: "#111827", o: "#9ca3af" },
};

/**
 * The spell scroll drop (DROP_ART) with its 2 × 2 seal grown to 5 × 4 over the
 * bottom roll, so the school colour reads on the floor.
 */
export const SEALED_DROP_ROWS: readonly string[] = [
    ...DROP_ART.rows.slice(0, 9),
    "..OWPPOOOOOPrO..",
    "..OWPORoRRdOrO..",
    ".OOOOORRRRdOOOO.",
    "OWWWWOdRddOWWOkO",
    "OrrrrrOOOOOrrOsO",
    ...DROP_ART.rows.slice(14),
];

export const sealedDropImage = (school: SealSchool): string => `sealed-drop-${school}.png`;

/** A school's world-drop sprite at 1×: SEALED_DROP_ROWS in the school's seal colours. */
export const buildSealedDrop = (school: SealSchool): RgbaImage => {
    const image: RgbaImage = {
        width: DROP_SIZE,
        height: DROP_SIZE,
        data: new Uint8Array(DROP_SIZE * DROP_SIZE * 4),
    };
    const art = {
        rows: SEALED_DROP_ROWS,
        colours: { ...DROP_ART.colours, ...SEAL_COLOURS[school] },
    };
    blitCells(image, overrideToGrid(art), 0, 0, 1);
    return image;
};
