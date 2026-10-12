import sheets from "@config/bestiarySheets.json";
import { animationKeys } from "@entities/Enemy/animationKeys";

// The Phase 17 creatures (#621), baked by scripts/build-enemy-sheets.ts into the
// `bestiary` atlas: one frame per creature, each an 8-column grid of 24×32 cells
// in seven rows — walk-right, walk-left (walk-right mirrored), idle, death, then
// the one-shots spawn, attack and cast, present only where the source sheet has
// them. The manifest says how many frames each row holds. The first four use the
// keys Enemy and Monster already play (see animationKeys); the one-shots are
// registered for the abilities that will play them (#622 on).

export const BESTIARY_ATLAS = sheets.atlas;
export const BESTIARY_FRAME_WIDTH = sheets.frameWidth;
export const BESTIARY_FRAME_HEIGHT = sheets.frameHeight;

const COLUMNS = sheets.columns;
const ROW = { walkRight: 0, walkLeft: 1, idle: 2, death: 3 } as const;

/** One-shot animations a creature may have, in sheet-row order after death. */
export const BESTIARY_EXTRAS = ["spawn", "attack", "cast"] as const;
export type BestiaryExtra = (typeof BESTIARY_EXTRAS)[number];
const EXTRA_ROW: Record<BestiaryExtra, number> = { spawn: 4, attack: 5, cast: 6 };

interface CreatureFrames {
    walk: number;
    idle: number;
    death: number;
    spawn?: number;
    attack?: number;
    cast?: number;
}

/** The key a creature's one-shot animation is registered under. */
export const bestiaryExtraKey = (id: string, extra: BestiaryExtra): string => `${id}-${extra}`;

export type BestiaryCreature = keyof typeof sheets.creatures;
export const BESTIARY_CREATURES = Object.keys(sheets.creatures) as BestiaryCreature[];

export interface SheetAnimation {
    key: string;
    frames: { start: number; end: number };
    repeat: number;
}

/** Every animation one creature's sheet plays, as frame-index ranges. */
export function bestiaryAnimations(id: BestiaryCreature): SheetAnimation[] {
    const frames: CreatureFrames = sheets.creatures[id];
    const { walk, idle, death } = frames;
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
        ...BESTIARY_EXTRAS.flatMap((extra) => {
            const count = frames[extra];
            return count
                ? [
                      {
                          key: bestiaryExtraKey(id, extra),
                          frames: row(EXTRA_ROW[extra], count),
                          repeat: 0,
                      },
                  ]
                : [];
        }),
    ];
}
