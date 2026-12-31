// Lingering status effects' pixel overlays (#1226). One sheet, a row per kind,
// drawn on the hero's art-pixel grid by scripts/build-status-fx.ts
// (npm run status-fx:build).

/** Texture key of the sheet. */
export const STATUS_FX_TEXTURE = "status-fx";
/** A frame's side in art pixels; shown at the sprite's own scale. */
export const STATUS_FX_CELL = 34;
/** Frames across the sheet; shorter loops leave the rest of their row empty. */
export const STATUS_FX_COLUMNS = 8;

/** Where on the sprite an overlay sits. */
export type StatusAnchor = "head" | "feet" | "body";

interface StatusFxDef {
    anchor: StatusAnchor;
    frames: number;
    /** One pass through the frames, in ms. */
    durationMs: number;
    /** Plays once and holds its last frame instead of looping. */
    hold?: boolean;
}

/** In sheet row order. */
export const STATUS_FX = {
    stun: { anchor: "head", frames: 8, durationMs: 900 },
    root: { anchor: "feet", frames: 6, durationMs: 400, hold: true },
    slow: { anchor: "feet", frames: 6, durationMs: 900 },
    frozen: { anchor: "body", frames: 4, durationMs: 1200 },
    burn: { anchor: "body", frames: 6, durationMs: 600 },
    poison: { anchor: "body", frames: 8, durationMs: 1200 },
    bleed: { anchor: "body", frames: 6, durationMs: 900 },
    weaken: { anchor: "body", frames: 6, durationMs: 900 },
} as const satisfies Record<string, StatusFxDef>;

export type StatusKind = keyof typeof STATUS_FX;
export const STATUS_KINDS = Object.keys(STATUS_FX) as StatusKind[];

export const statusFxDef = (kind: StatusKind): StatusFxDef => STATUS_FX[kind];

/** The sheet's frame numbers for `kind`, in order. */
export const statusFxFrames = (kind: StatusKind): number[] =>
    Array.from(
        { length: STATUS_FX[kind].frames },
        (_, n) => STATUS_KINDS.indexOf(kind) * STATUS_FX_COLUMNS + n
    );
