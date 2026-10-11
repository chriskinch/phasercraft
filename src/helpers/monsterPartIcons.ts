// Pixel recipes for the 15 monster-part icons (#630), baked into the crafting
// atlas by `npm run parts:build` (scripts/build-monster-parts.ts).
//
// The crafting atlas *is* the Raven Fantasy 16×16 icon pack (Clockwork Raven
// Studios, `assets/atlas/Raven Fantasy - …/16x16/<n>.png`), so every part starts
// from one of that pack's icons and is recoloured within the pack's own palette
// (Resurrect 64) and, where needed, touched up with a few overlay pixels. That
// keeps the parts one family with scrap/cloth/ichor/bone by construction.
//
// Pure pixel logic only (unit-tested); the script does the file IO.
import type { RgbaImage } from "./scrollSprites";

export const ICON_SIZE = 16;

/** The pack's outline colour — never recoloured. */
export const OUTLINE = "#2e222f";

export interface PartIconRecipe {
    /** Raven pack 16×16 icon number (`16x16/<src>.png`); omit for a hand-drawn icon. */
    src?: number;
    /** Mirror the source (applied before recolour/overlay). */
    flipX?: boolean;
    flipY?: boolean;
    /**
     * Dark→light ramp the source's non-outline colours are remapped onto, by
     * luminance rank. Omit to keep the source's own colours.
     */
    ramp?: string[];
    /** Pixels drawn on top, as `[x, y, "#rrggbb"]`. */
    overlay?: [number, number, string][];
    /**
     * Pixel art drawn last, from the top-left: one string per row, one char per
     * pixel, looked up in `colours`; `.` leaves the pixel as it is. With no `src`
     * this is the whole icon.
     */
    art?: { rows: string[]; colours: Record<string, string> };
}

// Resurrect 64 ramps (dark → light) used below.
const IVORY = ["#966c6c", "#ab947a", "#fdcbb0", "#ffffff"];
const PINK = ["#a24b6f", "#cf657f", "#ed8099", "#fdcbb0"];
const FUNGUS = ["#7a3045", "#ae2334", "#e83b3b", "#f68181"];
const SCLERA = ["#7f708a", "#9babb2", "#c7dcd0", "#ffffff"];
const GEL = ["#676633", "#a2a947", "#d5e04b", "#fbff86"];
const SLATE = ["#323353", "#484a77", "#4d65b4", "#4d9be6"];
const GRAVE = ["#45293f", "#694f62", "#7f708a", "#c7dcd0"];

const W = "#ffffff";
const D = OUTLINE;

// Keyed by component id (also the atlas frame name and the
// `graphics/images/loot/crafting/<id>.png` file name).
export const PART_ICON_RECIPES: Record<string, PartIconRecipe> = {
    // Red-capped mushroom (the fungant's own cap).
    "spore-cap": { src: 1041 },
    // Hand-drawn: pointed red hat with a curled tip and a fur brim.
    "gnome-cap": {
        art: {
            rows: [
                "................",
                "....XXXX........",
                "...XddddX.......",
                "...XcXXddX......",
                "....X..XdcX.....",
                ".......XdcbX....",
                "......XddcbX....",
                "......XdccbbX...",
                ".....XddccbbX...",
                ".....XdcccbbX...",
                "....XddcccbbbX..",
                "...XddccccbbbX..",
                "..XlllllllllkkX.",
                "..XlmmmmmmmkkkX.",
                "...XXXXXXXXXXX..",
            ],
            colours: {
                X: D,
                b: "#7a3045",
                c: "#ae2334",
                d: "#e83b3b",
                l: W,
                m: "#c7dcd0",
                k: "#9babb2",
            },
        },
    },
    // Crescent tusk, in ivory.
    "boar-tusk": { src: 209, ramp: IVORY },
    // Twin sparkles, in pink.
    "fairy-dust": { src: 233, ramp: PINK },
    // Heart in mushroom red, with cap spots.
    "mycelium-heart": {
        src: 35,
        ramp: FUNGUS,
        overlay: [
            [4, 5, W],
            [5, 5, W],
            [5, 6, W],
            [10, 5, W],
            [11, 5, W],
            [7, 9, W],
            [8, 9, W],
        ],
    },
    // Neckerchief, in the pack's own leather brown.
    "bandit-sash": { src: 597 },
    // Hand-drawn: a big yellowed fang.
    "orc-tooth": {
        art: {
            rows: [
                "................",
                "....XXXXXXXX....",
                "...XllllllmmX...",
                "...XlwwllmmkX...",
                "...XlwllllmkX...",
                "...XlwlllmmkX...",
                "....XlllmmkX....",
                "....XllllmkX....",
                "....XlllmmkX....",
                ".....XllmkX.....",
                ".....XllmkX.....",
                "......XlmkX.....",
                "......XlkX......",
                ".......XkX......",
                ".......XX.......",
            ],
            colours: { X: D, w: W, l: "#fdcbb0", m: "#ab947a", k: "#966c6c" },
        },
    },
    // Sphere as an eyeball: pale sclera, green iris, slit pupil.
    "bog-eye": {
        src: 952,
        ramp: SCLERA,
        overlay: [
            [7, 6, "#239063"],
            [8, 6, "#239063"],
            [6, 7, "#239063"],
            [7, 7, "#1ebc73"],
            [8, 7, D],
            [9, 7, "#1ebc73"],
            [6, 8, "#239063"],
            [7, 8, "#1ebc73"],
            [8, 8, D],
            [9, 8, "#1ebc73"],
            [7, 9, "#239063"],
            [8, 9, "#239063"],
            [6, 6, W],
        ],
    },
    // Hand-drawn: red tail curling down from a spade tip.
    "devil-tail": {
        art: {
            rows: [
                ".......XX.......",
                "......XddX......",
                ".....XddccX.....",
                "....XddcccbX....",
                "...XdddccccbX...",
                "...XXXXdcbXXX...",
                "......XdcbX.....",
                ".......XdcbX....",
                "........XdcbX...",
                "........XdccbX..",
                "........XdccbX..",
                ".XX....XdcccbX..",
                "XdcX..XdccbbX...",
                "XdcbXXdccbbX....",
                ".XbbbbbbbbX.....",
                "..XXXXXXXX......",
            ],
            colours: { X: D, b: "#7a3045", c: "#ae2334", d: "#e83b3b" },
        },
    },
    // Chequered plate, in the dinosaur's slate blue.
    "dino-scale": { src: 40, ramp: SLATE },
    // Four-point star, as is.
    "ice-shuriken": { src: 234 },
    // Orb in gel yellow with a dark nucleus.
    "gel-core": {
        src: 888,
        ramp: GEL,
        overlay: [
            [7, 8, "#676633"],
            [8, 8, "#676633"],
            [7, 9, "#676633"],
            [8, 9, "#4c3e24"],
            [5, 4, W],
        ],
    },
    // Green pelt.
    "troll-hide": { src: 892 },
    // Violet crystal with a glowing rune nick.
    "rune-shard": {
        src: 933,
        overlay: [
            [8, 6, "#8ff8e2"],
            [7, 7, "#8ff8e2"],
            [8, 8, "#8ff8e2"],
            [7, 9, "#8ff8e2"],
        ],
    },
    // Dust pile, in grave grey, with a ghostly wisp rising off it.
    "grave-dust": {
        src: 850,
        ramp: GRAVE,
        overlay: [
            [8, 3, "#30e1b9"],
            [9, 2, "#30e1b9"],
            [9, 1, "#8ff8e2"],
            [8, 0, "#8ff8e2"],
        ],
    },
};

const hex = (r: number, g: number, b: number): string =>
    "#" + [r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("");

const rgb = (h: string): [number, number, number] => [
    parseInt(h.slice(1, 3), 16),
    parseInt(h.slice(3, 5), 16),
    parseInt(h.slice(5, 7), 16),
];

const luminance = (h: string): number => {
    const [r, g, b] = rgb(h);
    return 0.299 * r + 0.587 * g + 0.114 * b;
};

const pixelAt = (img: RgbaImage, x: number, y: number) => {
    const i = (y * img.width + x) * 4;
    return img.data.subarray(i, i + 4);
};

/**
 * Build one 16×16 part icon from its recipe and its 16×16 source icon (`null`
 * for a hand-drawn recipe with no `src`).
 */
export const buildPartIcon = (source: RgbaImage | null, recipe: PartIconRecipe): RgbaImage => {
    if (source && (source.width !== ICON_SIZE || source.height !== ICON_SIZE)) {
        throw new Error(`source icon ${recipe.src} is not ${ICON_SIZE}×${ICON_SIZE}`);
    }
    if (!source && recipe.src !== undefined) throw new Error(`missing source icon ${recipe.src}`);
    const out: RgbaImage = {
        width: ICON_SIZE,
        height: ICON_SIZE,
        data: new Uint8Array(ICON_SIZE * ICON_SIZE * 4),
    };
    if (source) {
        for (let y = 0; y < ICON_SIZE; y++) {
            for (let x = 0; x < ICON_SIZE; x++) {
                const sx = recipe.flipX ? ICON_SIZE - 1 - x : x;
                const sy = recipe.flipY ? ICON_SIZE - 1 - y : y;
                pixelAt(out, x, y).set(pixelAt(source, sx, sy));
            }
        }
    }

    if (recipe.ramp) {
        // Distinct opaque non-outline colours, darkest first, spread over the ramp.
        const colours = new Set<string>();
        for (let i = 0; i < out.data.length; i += 4) {
            if (out.data[i + 3] === 0) continue;
            const c = hex(out.data[i], out.data[i + 1], out.data[i + 2]);
            if (c !== OUTLINE) colours.add(c);
        }
        const sorted = [...colours].sort((a, b) => luminance(a) - luminance(b));
        const ramp = recipe.ramp;
        const map = new Map(
            sorted.map((c, i) => [
                c,
                ramp[
                    sorted.length === 1
                        ? ramp.length - 1
                        : Math.round((i * (ramp.length - 1)) / (sorted.length - 1))
                ],
            ])
        );
        for (let i = 0; i < out.data.length; i += 4) {
            if (out.data[i + 3] === 0) continue;
            const to = map.get(hex(out.data[i], out.data[i + 1], out.data[i + 2]));
            if (to) out.data.set(rgb(to), i);
        }
    }

    for (const [x, y, colour] of recipe.overlay ?? []) {
        pixelAt(out, x, y).set([...rgb(colour), 255]);
    }
    if (recipe.art) {
        const { rows, colours } = recipe.art;
        rows.forEach((row, y) =>
            [...row].forEach((ch, x) => {
                if (ch === ".") return;
                const colour = colours[ch];
                if (!colour) throw new Error(`art colour "${ch}" is not defined`);
                pixelAt(out, x, y).set([...rgb(colour), 255]);
            })
        );
    }
    return out;
};

/** Copy a 16×16 icon into `atlas` at (x, y). */
export const blitIcon = (atlas: RgbaImage, icon: RgbaImage, x: number, y: number): void => {
    for (let row = 0; row < icon.height; row++) {
        const from = row * icon.width * 4;
        atlas.data.set(
            icon.data.subarray(from, from + icon.width * 4),
            ((y + row) * atlas.width + x) * 4
        );
    }
};

export interface AtlasFrame {
    filename: string;
    frame: { x: number; y: number; w: number; h: number };
    rotated: boolean;
    trimmed: boolean;
    spriteSourceSize: { x: number; y: number; w: number; h: number };
    sourceSize: { w: number; h: number };
}

const frameAt = (filename: string, x: number, y: number): AtlasFrame => ({
    filename,
    frame: { x, y, w: ICON_SIZE, h: ICON_SIZE },
    rotated: false,
    trimmed: false,
    spriteSourceSize: { x: 0, y: 0, w: ICON_SIZE, h: ICON_SIZE },
    sourceSize: { w: ICON_SIZE, h: ICON_SIZE },
});

/**
 * Where each part goes in the atlas: an existing frame of that name keeps its
 * slot (so re-running the bake is idempotent); a new one takes the next grid
 * cell after the last frame. Existing frames and their order are untouched.
 * Throws if the atlas has no room left (it is never resized).
 */
export const placeFrames = (
    frames: AtlasFrame[],
    names: string[],
    atlasWidth: number,
    atlasHeight: number
): AtlasFrame[] => {
    const result = [...frames];
    const cols = atlasWidth / ICON_SIZE;
    const last = frames.reduce(
        (max, f) => Math.max(max, (f.frame.y / ICON_SIZE) * cols + f.frame.x / ICON_SIZE),
        -1
    );
    let next = last + 1;
    for (const name of names) {
        if (result.some((f) => f.filename === name)) continue;
        const x = (next % cols) * ICON_SIZE;
        const y = Math.floor(next / cols) * ICON_SIZE;
        if (y + ICON_SIZE > atlasHeight) throw new Error(`no atlas room for "${name}"`);
        result.push(frameAt(name, x, y));
        next++;
    }
    return result;
};
