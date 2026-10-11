import sheets from "@config/bestiarySheets.json";
import { animationKeys } from "@entities/Enemy/animationKeys";

// The Phase 17 creatures (#621), baked by scripts/build-enemy-sheets.ts into the
// `bestiary` atlas: one frame per creature, each an 8-column grid of 24×32 cells
// in four rows — walk-right, walk-left (walk-right mirrored), idle, death. The
// manifest says how many frames each row holds; the keys are the ones Enemy and
// Monster already play (see animationKeys).

export const BESTIARY_ATLAS = sheets.atlas;
export const BESTIARY_FRAME_WIDTH = sheets.frameWidth;
export const BESTIARY_FRAME_HEIGHT = sheets.frameHeight;

const COLUMNS = sheets.columns;
const ROW = { walkRight: 0, walkLeft: 1, idle: 2, death: 3 } as const;

export type BestiaryCreature = keyof typeof sheets.creatures;
export const BESTIARY_CREATURES = Object.keys(sheets.creatures) as BestiaryCreature[];

export interface SheetAnimation {
    key: string;
    frames: { start: number; end: number };
    repeat: number;
}

/** The four animations one creature's sheet plays, as frame-index ranges. */
export function bestiaryAnimations(id: BestiaryCreature): SheetAnimation[] {
    const { walk, idle, death } = sheets.creatures[id];
    const keys = animationKeys(id);
    const row = (r: number, frames: number) => ({
        start: r * COLUMNS,
        end: r * COLUMNS + frames - 1,
    });
    return [
        { key: keys.walkRight, frames: row(ROW.walkRight, walk), repeat: -1 },
        { key: keys.walkLeft, frames: row(ROW.walkLeft, walk), repeat: -1 },
        { key: keys.idle, frames: row(ROW.idle, idle), repeat: -1 },
        { key: keys.death, frames: row(ROW.death, death), repeat: 0 },
    ];
}
