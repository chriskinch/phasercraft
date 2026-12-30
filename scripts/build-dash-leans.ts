// Bakes the dash's lean frames (#1207) into one strip:
//   public/graphics/spritesheets/player/dash-lean.png
//
//   npm run leans:build
//
// Each lean starts from the sheet's second walk-right frame (the run pose). The
// body above the feet moves 3px forward and 2px down, the back boot slides 2px
// back, and the gap that opens between them is filled with the leg colour and
// outlined, so the sprite never stretches or skews. Chris may touch frames up by
// hand afterwards; rerunning this overwrites them.
import { writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { DASH_LEAN_SHEETS } from "../src/config/dashLean.ts";
import { encodePng } from "./png.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SHEET_DIR = path.join(ROOT, "public/graphics/spritesheets/player");
const W = 24;
const H = 32;
const RUN_FRAME_X = 24;
const UP = 3;
const DROP = 2;
const FOOT_BACK = 2;
const OUTLINE = [11, 11, 11, 255] as const;

type Px = [number, number, number, number];
type Frame = Px[][]; // [y][x]

const blank = (): Frame =>
    Array.from({ length: H }, () => Array.from({ length: W }, () => [0, 0, 0, 0] as Px));
const solid = (p: Px) => p[3] !== 0;
const same = (a: Px, b: readonly number[]) => a.every((v, i) => v === b[i]);

async function runFrame(file: string): Promise<Frame> {
    const { data, info } = await sharp(path.join(SHEET_DIR, file))
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
    const f = blank();
    for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++) {
            const i = (y * info.width + RUN_FRAME_X + x) * 4;
            f[y]![x] = [data[i]!, data[i + 1]!, data[i + 2]!, data[i + 3]!];
        }
    return f;
}

function bbox(f: Frame) {
    let l = W,
        r = 0,
        t = H,
        b = 0;
    f.forEach((row, y) =>
        row.forEach((p, x) => {
            if (!solid(p)) return;
            l = Math.min(l, x);
            r = Math.max(r, x + 1);
            t = Math.min(t, y);
            b = Math.max(b, y + 1);
        })
    );
    return { l, r, t, b };
}

function lean(f: Frame): Frame {
    const { l, r, b } = bbox(f);
    const cut = b - 7;
    const mid = Math.floor((l + r) / 2);
    const up = Math.min(UP, W - r);
    const o = blank();
    const put = (x: number, y: number, p: Px) => {
        if (x >= 0 && x < W && y >= 0 && y < H && solid(p)) o[y]![x] = p;
    };
    // Feet: the front one stays, the back one slides back.
    for (let y = cut; y < H; y++)
        for (let x = 0; x < W; x++) put(x < mid ? x - FOOT_BACK : x, y, f[y]![x]!);
    // Body: forward and down, drawn over the feet.
    for (let y = 0; y < cut; y++) for (let x = 0; x < W; x++) put(x + up, y + DROP, f[y]![x]!);
    // Leg colour: the commonest non-outline colour among the original feet.
    const counts = new Map<string, { p: Px; n: number }>();
    for (let y = cut; y < b; y++)
        for (const p of f[y]!) {
            if (!solid(p) || same(p, OUTLINE) || p[0] + p[1] + p[2] <= 60) continue;
            const k = p.join();
            counts.set(k, { p, n: (counts.get(k)?.n ?? 0) + 1 });
        }
    const leg = [...counts.values()].sort((a, c) => c.n - a.n)[0]?.p ?? ([...OUTLINE] as Px);
    // Fill the gap that opens in each leg row, then outline what borders empty space.
    for (let y = cut - 1; y < Math.min(H, b + DROP); y++) {
        const xs = o[y]!.flatMap((p, x) => (solid(p) ? [x] : []));
        if (!xs.length) continue;
        for (let x = xs[0]!; x <= xs[xs.length - 1]!; x++)
            if (!solid(o[y]![x]!)) o[y]![x] = [...leg] as Px;
    }
    const before = o.map((row) => row.map((p) => [...p] as Px));
    for (let y = cut - 1; y < H; y++)
        for (let x = 0; x < W; x++) {
            const p = before[y]![x]!;
            if (!solid(p) || same(p, OUTLINE)) continue;
            const edge = [
                [1, 0],
                [-1, 0],
                [0, 1],
                [0, -1],
            ].some(([dx, dy]) => {
                const nx = x + dx!,
                    ny = y + dy!;
                return nx < 0 || nx >= W || ny < 0 || ny >= H || !solid(before[ny]![nx]!);
            });
            if (edge) o[y]![x] = [...OUTLINE] as Px;
        }
    return o;
}

const frames = await Promise.all(
    DASH_LEAN_SHEETS.map(async (sheet) =>
        lean(await runFrame(`${sheet === "player" ? "noob" : sheet}.gif`))
    )
);
const width = W * frames.length;
const data = new Uint8Array(width * H * 4);
frames.forEach((f, n) =>
    f.forEach((row, y) => row.forEach((p, x) => data.set(p, (y * width + n * W + x) * 4)))
);
writeFileSync(path.join(SHEET_DIR, "dash-lean.png"), encodePng({ width, height: H, data }));
console.log(`dash-lean.png: ${frames.length} frames`);
