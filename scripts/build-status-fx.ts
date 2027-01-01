// Draws the lingering status effects' overlays (#1226) into one sheet:
//   public/graphics/spritesheets/effects/status-fx.png
//
//   npm run status-fx:build
//
// One row per kind (src/config/statusFx.ts), one 34px cell per frame, on the
// hero's art-pixel grid: the hero stands in the box from (8, 10) to (26, 32).
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
    STATUS_FX,
    STATUS_FX_CELL as CELL,
    STATUS_FX_COLUMNS,
    STATUS_KINDS,
    type StatusKind,
} from "../src/config/statusFx.ts";
import { encodePng } from "./png.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "public/graphics/spritesheets/effects/status-fx.png");

// The hero's box in a cell, and the ground line under its boots.
const HX = 8;
const HY = 10;
const FEET = 31;
const INK = "#1d1b16";

type Palette = Record<string, string>;

const width = CELL * STATUS_FX_COLUMNS;
const height = CELL * STATUS_KINDS.length;
const data = new Uint8Array(width * height * 4);

/** Rounds halves to even, so a half-pixel step moves art the same way each time. */
const snap = (v: number): number => {
    const near = Math.round(v);
    return Math.abs(v % 1) === 0.5 && near % 2 !== 0 ? near - 1 : near;
};

/** One frame's brush: paints art pixels, clipped to the frame's cell. */
class Cell {
    private left: number;
    private top: number;

    constructor(kind: StatusKind, frame: number) {
        this.left = frame * CELL;
        this.top = STATUS_KINDS.indexOf(kind) * CELL;
    }

    px(x: number, y: number, colour: string, alpha = 255): void {
        const cx = snap(x);
        const cy = snap(y);
        if (cx < 0 || cx >= CELL || cy < 0 || cy >= CELL) return;
        const rgb = [1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16));
        data.set([...rgb, alpha], ((this.top + cy) * width + this.left + cx) * 4);
    }

    /** Rows of palette letters; "." is empty. */
    shape(x: number, y: number, rows: string[], palette: Palette, alpha = 255): void {
        rows.forEach((row, j) =>
            [...row].forEach((ch, i) => {
                if (ch !== ".") this.px(x + i, y + j, palette[ch]!, alpha);
            })
        );
    }
}

const STAR = ["..k..", ".kyk.", "kywyk", ".kyk.", "..k.."];
const STAR_BEHIND = [".y.", "yyy", ".y."];

const ROOTS: Array<[number, string[]]> = [
    [HX + 1, ["..l..", ".kgk.", ".kbk.", "kbhk.", "kbk..", ".kbk.", "kbbk."]],
    [HX + 7, ["l....", "gk...", "kbk..", ".kbk.", ".kbhk", "kbk..", "kbbk."]],
    [HX + 12, ["...l.", "..kgk", ".kbk.", "kbhk.", ".kbk.", "..kbk", ".kbbk"]],
];

const FLAKES = [
    [7, 9],
    [4, 5],
    [15, 9],
    [2, 9],
    [0, 7],
    [8, 8],
    [7, 3],
    [15, 8],
    [15, 6],
    [4, 3],
    [4, 8],
    [12, 0],
];

const FLAMES = [
    ["..y..", ".yoy.", "yoroy", ".rrr.", "..r.."],
    [".y...", "..yo.", ".yoro", ".rrr.", "..r.."],
    ["...y.", ".oy..", "oroy.", ".rrr.", "..r.."],
];

const DRAW: Record<StatusKind, (cell: Cell, k: number) => void> = {
    // Three stars circling the helmet; the ones behind are smaller and darker.
    stun(cell, k) {
        const stars = [0, 1, 2].map((s) => {
            const a = ((k / 8 + s / 3) % 1) * Math.PI * 2;
            return {
                x: (98 + Math.cos(a) * 44 - 15) / 6,
                y: (58 + Math.sin(a) * 10 - 15) / 6,
                front: Math.sin(a) > 1e-9,
            };
        });
        for (const s of stars)
            if (!s.front) cell.shape(s.x + 1, s.y + 1, STAR_BEHIND, { y: "#a8862a" }, 220);
        for (const s of stars)
            if (s.front) cell.shape(s.x, s.y, STAR, { y: "#ffd23f", w: "#ffffff", k: INK });
    },
    // Roots growing up out of churned earth to grip the boots.
    root(cell, k) {
        const palette = { k: INK, b: "#8a5a2b", h: "#b07a3e", g: "#4f9a34", l: "#9be05a" };
        for (const [x, rows] of ROOTS) {
            const grown = rows.slice(-Math.min(k + 3, 7));
            cell.shape(x, FEET - grown.length + 2, grown, palette);
        }
        for (let i = 0; i < 17; i++) cell.px(HX + i, FEET + 1, i % 2 ? "#3d2a18" : "#5a3d22", 230);
    },
    // A frost patch under the feet and flakes drifting down the legs.
    slow(cell, k) {
        for (let i = 0; i < 17; i++) {
            cell.px(HX + i, FEET + 1, "#7fc8ff", 200);
            if (i % 2 === 0) cell.px(HX + i, FEET, "#d8f0ff", 230);
        }
        for (let i = 1; i < 17; i += 4) cell.px(HX + i, FEET + 2, "#4f9fe0", 160);
        for (const [x, y] of FLAKES)
            cell.px(HX + x!, FEET - 9 + ((y! + k) % 9), (y! + k) % 3 ? "#ffffff" : "#bfe6ff", 220);
    },
    // A clear block of ice with a glint moving across it.
    frozen(cell, k) {
        for (let j = 2; j < 19; j++)
            for (let i = 1; i < 17; i++) cell.px(HX + i, HY + j, "#a9dcff", 70);
        const block = [
            `.${"i".repeat(16)}.`,
            `iw${"i".repeat(14)}bi`,
            ...Array<string>(17).fill(`i${".".repeat(16)}i`),
            `ib${"i".repeat(14)}bi`,
            `.${"b".repeat(16)}.`,
        ];
        cell.shape(HX, HY, block, { i: "#a9dcff", w: "#e8f7ff", b: "#5aa7e6" }, 190);
        const glint = [
            [2, 4],
            [14, 10],
            [5, 15],
        ][k];
        if (glint) cell.px(HX + glint[0]!, HY + glint[1]!, "#ffffff");
    },
    // Three flames on the body, embers rising off it.
    burn(cell, k) {
        const palette = { y: "#ffd23f", o: "#ff9a2e", r: "#e8452c" };
        [
            [1, 6],
            [11, 9],
            [5, 14],
        ].forEach(([x, y], n) => cell.shape(HX + x!, HY + y!, FLAMES[(k + n) % 3]!, palette));
        for (let n = 0; n < 3; n++)
            cell.px(HX + 3 + n * 5 + (k % 2), HY + 5 - ((k * 2 + n * 3) % 8), "#ff9a2e", 220);
    },
    // Bubbles rising off the body and popping.
    poison(cell, k) {
        [
            [1, 0],
            [5, 2],
            [9, 5],
            [14, 3],
            [3, 6],
            [12, 7],
        ].forEach(([x, offset]) => {
            const t = (k + offset!) % 8;
            const y = HY + 15 - t * 2;
            const bubble = t > 1 ? [".g.", "gwg", ".g."] : ["g"];
            if (t < 6) cell.shape(HX + x!, y, bubble, { g: "#8fd14f", w: "#d6f5a8" }, 230);
            else if (t === 6)
                cell.shape(HX + x! - 1, y, ["g.g", "...", "g.g"], { g: "#4c8a2a" }, 200);
        });
    },
    // Drops falling to a small pool at the feet.
    bleed(cell, k) {
        const palette = { r: "#c8262b", d: "#7a1418" };
        [
            [1, 0],
            [15, 2],
            [9, 4],
        ].forEach(([x, offset]) => {
            const t = (k + offset!) % 6;
            cell.shape(HX + x!, HY + 13 + t * 1.5, t < 5 ? [".r", "rr", "dr"] : ["rdr"], palette);
        });
        for (let i = 4; i < 13; i++) cell.px(HX + i, FEET + 1, "#7a1418", 220);
        for (let i = 6; i < 11; i++) cell.px(HX + i, FEET, "#c8262b", 200);
    },
    // Pale arrows sinking down both sides.
    weaken(cell, k) {
        [HX - 5, HX + 16].forEach((x, n) => {
            for (let m = 0; m < 2; m++)
                cell.shape(
                    x,
                    HY + 2 + ((k + m * 3 + n) % 6) * 3,
                    ["p...p", ".p.p.", "..p.."],
                    { p: "#b3a6d1" },
                    240
                );
        });
    },
};

for (const kind of STATUS_KINDS)
    for (let k = 0; k < STATUS_FX[kind].frames; k++) DRAW[kind](new Cell(kind, k), k);

mkdirSync(path.dirname(OUT), { recursive: true });
writeFileSync(OUT, encodePng({ width, height, data }));
console.log(`status-fx.png: ${STATUS_KINDS.length} effects`);
