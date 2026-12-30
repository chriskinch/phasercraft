// The dash's lean frame (#1207): one static 24×32 frame per player sheet, shown
// for the whole dash and mirrored for a dash to the left. All of them sit in
// one strip, public/graphics/spritesheets/player/dash-lean.png, baked by
// scripts/build-dash-leans.ts (npm run leans:build) from each sheet's run frame.

/** Texture key of the strip. */
export const DASH_LEAN_TEXTURE = "dash-lean";

/** Player sheet texture keys, in strip order; "player" is the starting (noob) sheet. */
export const DASH_LEAN_SHEETS = [
    "player",
    "cleric",
    "mage",
    "occultist",
    "ranger",
    "warrior",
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
    "ascension-boss",
] as const;

/** The strip frame for a sheet's lean, or undefined for a sheet without one. */
export function dashLeanFrame(sheet: string): number | undefined {
    const index = (DASH_LEAN_SHEETS as readonly string[]).indexOf(sheet);
    return index === -1 ? undefined : index;
}
