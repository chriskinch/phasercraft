// Bakes the Phase 17 bestiary creatures (#621) from assets/source into one atlas:
//   public/graphics/atlas/atlas-bestiary.{png,json}   — one frame per creature
//   src/config/bestiarySheets.json                     — frame counts per row
//
//   npm run enemies:build
//
// Sources mix the fantasy_ series (forest/desert/taiga/cave/dungeonSprites_) and
// the KingBell pack's Set 2. Their cells differ (16×24, 24×24, 28×28, 32×32) and
// so does where the feet sit in them, so every creature is re-laid into the
// 24×32 cell the player and the original enemies use: an Enemy sizes its body to
// that cell, and so does the spawner's footprint check.
//
// Each creature's art is shifted by one offset for the whole sheet — content
// centred on the cell from its idle and walk frames, feet on the cell's floor —
// so frames never jitter against each other. Death frames may lean further out;
// anything past the cell edge is clipped.
//
// Only right-facing frames are read; the walk-left row is walk-right mirrored
// (as the player sheets do), so the rows match the frame ranges
// src/config/bestiaryAnimations.ts registers: walk-right, walk-left, idle,
// death, then spawn, attack and cast for the creatures whose sheet has them.
import { writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { encodePng } from "./png.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SOURCE = path.join(ROOT, "assets/source");
const ATLAS_DIR = path.join(ROOT, "public/graphics/atlas");
const MANIFEST = path.join(ROOT, "src/config/bestiarySheets.json");

/** Output cell: the player's and the original enemies'. */
const CELL_W = 24;
const CELL_H = 32;
/** Longest row any creature uses (the fantasy_ desert/taiga runs). */
const COLS = 8;
/**
 * walk-right, walk-left, idle, death, then the optional one-shots — spawn,
 * attack, cast — for the creatures whose sheet has them (left empty otherwise).
 */
const ROWS = 7;
/** Creatures per atlas row. */
const ATLAS_COLS = 3;

const KINGBELL_SET_2 = "50_Characters_KingBell/__SET 2 50 Enemies and Rivals";

interface Row {
    row: number;
    frames: number;
    /**
     * Frames per source row before the animation carries on at the start of
     * the next one: the cave sheets split their 8-frame anims over two rows of 4.
     */
    perRow?: number;
}

type Extra = "spawn" | "attack" | "cast";
const EXTRAS: Extra[] = ["spawn", "attack", "cast"];

interface Creature {
    /** Enemy id: texture key, animation key prefix and `config/enemies/` key. */
    id: string;
    sheet: string;
    /** Source cell size. */
    cellW: number;
    cellH: number;
    idle: Row;
    walk: Row;
    death: Row;
    spawn?: Row;
    attack?: Row;
    cast?: Row;
    /**
     * Exact colour swaps, applied in order: a recoloured creature (the biome
     * bosses, #1156) shares its source sheet's small palette, so each swap
     * is one [from, to] RGB pair.
     */
    palette?: [Rgb, Rgb][];
}

type Rgb = [number, number, number];

// Shared colours of the fantasy_ and camelot_ packs, as the boss concept
// board (2026-12-24) named them.
const GOLD: Rgb = [238, 181, 81];
const SKIN: Rgb = [210, 193, 177];

// Row numbers are 0-indexed. The fantasy_ readmes list each sheet's rows (the
// forest and dungeon packs ship none; theirs were read off the v1.4 per-frame
// folders and the sheets themselves). KingBell rows come from the pack's
// __Anims_Order_List (1-indexed there): 0 idle, 1 run, 3 die, 15 spawn from
// ground, 53 casting / spell-send. The forest/dungeon and cave sheets hold the
// right-facing frames in columns 0–3 and the left in 4–7; only 0–3 are read.
// Rows the source does not name (the boar's and gnome's third row, the troll's
// roll) are left out rather than guessed at.
const KINGBELL = { idle: row(0, 4), walk: row(1, 4), death: row(3, 4), spawn: row(15, 6) };
const CREATURES: Creature[] = [
    // Forest
    {
        ...creature("fungant", "forestSprites_ v1.2/fungant_.png", 24),
        spawn: row(0, 4),
        idle: row(1, 4),
        walk: row(2, 4),
        death: row(6, 4),
    },
    { ...creature("gnome", "forestSprites_ v1.2/gnome_.png", 24), ...plain(0, 1, 5) },
    { ...creature("boar", "forestSprites_ v1.2/boar_.png", 28), ...plain(0, 1, 5) },
    { ...creature("fairy", "forestSprites_ v1.2/fFairy_.png", 24), ...plain(0, 1, 5) },
    {
        ...creature("fungiant", "forestSprites_ v1.2/fungiant_.png", 28),
        spawn: row(0, 4),
        idle: row(1, 4),
        walk: row(2, 4),
        death: row(6, 4),
    },
    // Desert
    {
        ...creature("bandit", "desertSprites_ [version 1.0]/bandit_.png", 32),
        spawn: row(0, 4),
        idle: row(1, 4),
        walk: row(2, 8),
        death: row(8, 4),
    },
    {
        ...creature("orc", "desertSprites_ [version 1.0]/orc_.png", 32),
        idle: row(0, 4),
        walk: row(1, 8),
        death: row(7, 4),
    },
    {
        ...creature("bog-horror", `${KINGBELL_SET_2}/45_Monsters_C.png`, [16, 24]),
        ...KINGBELL,
        cast: row(53, 8),
    },
    {
        ...creature("devil", "desertSprites_ [version 1.0]/devil_.png", 32),
        spawn: row(0, 8),
        idle: row(1, 4),
        walk: row(2, 8),
        death: row(8, 4),
    },
    {
        ...creature("dinosaur", "desertSprites_ [version 1.0]/dinosaur_.png", 32),
        idle: row(0, 4),
        walk: row(1, 8),
        attack: row(5, 4),
        death: row(9, 4),
    },
    // Tundra
    {
        ...creature("frost-ninja", `${KINGBELL_SET_2}/17_Scout_C.png`, [16, 24]),
        ...KINGBELL,
        cast: row(53, 8),
    },
    {
        ...creature("gel-slime", "caveSprites_/slime_.png", 32),
        spawn: row(0, 4),
        idle: row(1, 4),
        walk: row(2, 8, 4),
        attack: row(6, 8, 4),
        death: row(12, 4),
    },
    {
        ...creature("troll", "taigaSprites_ [version 1.0]/troll_.png", 32),
        idle: row(0, 4),
        walk: row(1, 8),
        death: row(8, 4),
    },
    { ...creature("hexer", "dungeonSprites_ v1.5/warlock_.png", 24), ...plain(0, 1, 4) },
    { ...creature("bonecaller", "dungeonSprites_ v1.5/necromancer_.png", 24), ...plain(0, 1, 4) },
    // Forest POIs (#1107): appended so earlier creatures keep their atlas frames.
    { ...creature("thief", "forestSprites_ v1.2/thief_.png", 24), ...plain(0, 1, 5) },
    // Forest POI-only (#1098), same row layout as the boar's sheet.
    { ...creature("golem", "forestSprites_ v1.2/golem_.png", 28), ...plain(0, 1, 5) },
    { ...creature("ogre", "forestSprites_ v1.2/ogre_.png", 28), ...plain(0, 1, 5) },
    // Fairy Ring leader (#1100): idle, walk, an attack row, hit, death.
    { ...creature("fairy-queen", "forestSprites_ v1.2/fairyQueen_.png", 24), ...plain(0, 1, 4) },
    // Biome bosses (#1156), recoloured as on the concept board Chris picked from.
    {
        ...creature("thornmane", "forestSprites_ v1.2/centaur_.png", 28),
        ...plain(0, 1, 5),
        palette: [
            [GOLD, [112, 150, 72]],
            [
                [237, 228, 218],
                [190, 220, 150],
            ],
        ],
    },
    {
        ...creature("dune-wyrm", "dungeonSprites_ v1.5/dragon_.png", 24),
        ...plain(0, 1, 6),
        palette: [
            [
                [85, 125, 85],
                [196, 150, 92],
            ],
            [SKIN, [238, 218, 172]],
            [GOLD, [237, 228, 218]],
        ],
    },
    {
        ...creature("winter-king", "camelot_ [version 1.0]/fisherKing_.png", 32),
        ...plain(0, 1, 6),
        palette: [
            [SKIN, [182, 202, 218]],
            [
                [118, 159, 166],
                [70, 95, 150],
            ],
            [GOLD, [180, 225, 250]],
            [
                [189, 170, 151],
                [150, 170, 190],
            ],
        ],
    },
];

function creature(id: string, sheet: string, cell: number | [number, number]) {
    const [cellW, cellH] = typeof cell === "number" ? [cell, cell] : cell;
    return { id, sheet, cellW, cellH };
}

function row(r: number, frames: number, perRow?: number): Row {
    return { row: r, frames, perRow };
}

/** Idle, walk and death rows of 4 frames each. */
function plain(idle: number, walk: number, death: number) {
    return { idle: row(idle, 4), walk: row(walk, 4), death: row(death, 4) };
}

/** Source cell (column, row) of frame `i` of `r`. */
function sourceCell({ row: r, frames, perRow = frames }: Row, i: number) {
    return { col: i % perRow, row: r + Math.floor(i / perRow) };
}

interface Raster {
    width: number;
    height: number;
    data: Buffer;
}

async function load(sheet: string, palette: [Rgb, Rgb][] = []): Promise<Raster> {
    const { data, info } = await sharp(path.join(SOURCE, sheet))
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
    for (const [from, to] of palette) {
        for (let i = 0; i < data.length; i += 4) {
            if (data[i + 3] === 0) continue;
            if (data[i] !== from[0] || data[i + 1] !== from[1] || data[i + 2] !== from[2]) continue;
            data[i] = to[0];
            data[i + 1] = to[1];
            data[i + 2] = to[2];
        }
    }
    return { width: info.width, height: info.height, data };
}

const alphaAt = (img: Raster, x: number, y: number): number =>
    img.data[(y * img.width + x) * 4 + 3]!;

/** Opaque bounds of the given rows' frames, in source-cell coordinates. */
function contentBounds(img: Raster, creature: Creature, rows: Row[]) {
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const r of rows) {
        for (let i = 0; i < r.frames; i++) {
            const { col, row } = sourceCell(r, i);
            for (let y = 0; y < creature.cellH; y++) {
                for (let x = 0; x < creature.cellW; x++) {
                    const sx = col * creature.cellW + x;
                    const sy = row * creature.cellH + y;
                    if (alphaAt(img, sx, sy) === 0) continue;
                    x0 = Math.min(x0, x);
                    x1 = Math.max(x1, x + 1);
                    y0 = Math.min(y0, y);
                    y1 = Math.max(y1, y + 1);
                }
            }
        }
    }
    if (x1 < 0) throw new Error(`${creature.id}: idle/walk frames are empty`);
    return { x0, y0, x1, y1 };
}

/** One creature's 8 × 7 sheet of 24×32 cells. */
async function buildSheet(creature: Creature): Promise<Raster> {
    const img = await load(creature.sheet, creature.palette);
    const bounds = contentBounds(img, creature, [creature.idle, creature.walk]);
    // Shift from source cell to output cell: centred, feet on the floor.
    const dx = Math.round(CELL_W / 2 - (bounds.x0 + bounds.x1) / 2);
    const dy = CELL_H - bounds.y1;

    const width = COLS * CELL_W;
    const height = ROWS * CELL_H;
    const out = Buffer.alloc(width * height * 4);
    const rows: (Row & { mirror: boolean })[] = [
        { ...creature.walk, mirror: false },
        { ...creature.walk, mirror: true },
        { ...creature.idle, mirror: false },
        { ...creature.death, mirror: false },
    ];
    // The one-shots keep their fixed output rows even when absent.
    const extras = EXTRAS.map((extra) => creature[extra]);

    [...rows, ...extras].forEach((source, r) => {
        if (!source) return;
        const mirror = "mirror" in source && source.mirror;
        for (let i = 0; i < source.frames; i++) {
            const { col, row } = sourceCell(source, i);
            for (let ty = 0; ty < CELL_H; ty++) {
                for (let tx = 0; tx < CELL_W; tx++) {
                    // Mirror inside the output cell, so a mirrored frame stays centred.
                    const ux = mirror ? CELL_W - 1 - tx : tx;
                    const x = ux - dx;
                    const y = ty - dy;
                    if (x < 0 || y < 0 || x >= creature.cellW || y >= creature.cellH) continue;
                    const src =
                        ((row * creature.cellH + y) * img.width + col * creature.cellW + x) * 4;
                    const dst = ((r * CELL_H + ty) * width + i * CELL_W + tx) * 4;
                    img.data.copy(out, dst, src, src + 4);
                }
            }
        }
    });

    return { width, height, data: out };
}

const sheets = await Promise.all(CREATURES.map(buildSheet));
const sheetW = COLS * CELL_W;
const sheetH = ROWS * CELL_H;
const atlasW = ATLAS_COLS * sheetW;
const atlasH = Math.ceil(CREATURES.length / ATLAS_COLS) * sheetH;
const atlas = Buffer.alloc(atlasW * atlasH * 4);

const frames = CREATURES.map((creature, i) => {
    const x = (i % ATLAS_COLS) * sheetW;
    const y = Math.floor(i / ATLAS_COLS) * sheetH;
    for (let row = 0; row < sheetH; row++) {
        const src = row * sheetW * 4;
        sheets[i]!.data.copy(atlas, ((y + row) * atlasW + x) * 4, src, src + sheetW * 4);
    }
    return {
        filename: creature.id,
        frame: { x, y, w: sheetW, h: sheetH },
        rotated: false,
        trimmed: false,
        spriteSourceSize: { x: 0, y: 0, w: sheetW, h: sheetH },
        sourceSize: { w: sheetW, h: sheetH },
    };
});

writeFileSync(
    path.join(ATLAS_DIR, "atlas-bestiary.png"),
    encodePng({ width: atlasW, height: atlasH, data: atlas })
);
writeFileSync(
    path.join(ATLAS_DIR, "atlas-bestiary.json"),
    JSON.stringify(
        {
            frames,
            meta: {
                image: "atlas-bestiary.png",
                format: "RGBA8888",
                size: { w: atlasW, h: atlasH },
                scale: 1,
            },
        },
        null,
        4
    ) + "\n"
);

const manifest = {
    atlas: "bestiary",
    frameWidth: CELL_W,
    frameHeight: CELL_H,
    columns: COLS,
    creatures: Object.fromEntries(
        CREATURES.map((creature) => [
            creature.id,
            {
                walk: creature.walk.frames,
                idle: creature.idle.frames,
                death: creature.death.frames,
                ...Object.fromEntries(
                    EXTRAS.filter((extra) => creature[extra]).map((extra) => [
                        extra,
                        creature[extra]!.frames,
                    ])
                ),
            },
        ])
    ),
};
writeFileSync(MANIFEST, JSON.stringify(manifest, null, 4) + "\n");

for (const { id, sheet } of CREATURES) console.log(`${id.padEnd(12)} ← ${sheet}`);
console.log(`atlas-bestiary.png ${atlasW}×${atlasH}, ${CREATURES.length} creatures`);
