// Each character is one deliberately placed 2×2 pixel cell. These layouts
// redraw the formerly narrow symbols for the 11×10-cell face; no resampling.
export const PALETTE: Record<string, readonly [number, number, number]> = {
    K: [20, 12, 28],
    W: [68, 36, 52],
    B: [48, 52, 109],
    N: [78, 74, 78],
    T: [133, 76, 48],
    G: [52, 101, 36],
    R: [208, 70, 72],
    S: [117, 113, 97],
    U: [89, 125, 206],
    O: [210, 125, 44],
    A: [133, 149, 161],
    V: [109, 170, 44],
    P: [210, 170, 153],
    C: [109, 194, 202],
    Y: [218, 212, 94],
    L: [222, 238, 214],
};

// The two rows immediately above the bottom outline are shared by every icon.
export const FOOTER = ["KKKKWWWWWWWKKKWK", "KWARRPLLLLLLANKK"] as const;
export const SHADOW_FACTOR = 0.55;

type Family = "warm" | "cool" | "green" | "stone";
const FRAMES: Record<Family, { rim: string; background: string }> = {
    warm: { rim: "OLYPORRROPYLO", background: "W" },
    cool: { rim: "ULYCUUUUUCYLU", background: "B" },
    green: { rim: "VLYAVVVVVAYLV", background: "K" },
    stone: { rim: "NLPASSSSSAPLN", background: "K" },
};
interface Redraw {
    family: Family;
    rows: readonly string[];
}
export const REDRAWS: Record<string, Redraw> = {
    icon_0009_blind: {
        family: "warm",
        rows: [
            "T.........T",
            ".RN.....NR.",
            "..OT...TO..",
            "...PYYYP...",
            "....YLY....",
            "....YLY....",
            "...PYYYP...",
            "..OT...TO..",
            ".RN.....NR.",
            "T.........T",
        ],
    },
    icon_0015_heal: {
        family: "cool",
        rows: [
            "...........",
            ".....U.....",
            "....UCU....",
            "....CLC....",
            "..UCCLCCU..",
            ".UCLLLLLCU.",
            "..UCCLCCU..",
            "....CLC....",
            "....UCU....",
            ".....U.....",
        ],
    },
    "icon_0017_fire-ball": {
        family: "warm",
        rows: [
            "......R....",
            ".....RO....",
            "....ROYR...",
            "...ROYOR...",
            "..ROYLORR..",
            "..OYLLLYO..",
            "..OYLLLYO..",
            "..ROYLLOO..",
            "...ROYYO...",
            "....ROO....",
        ],
    },
    icon_0020_shackle: {
        family: "warm",
        rows: [
            ".NTTTTTTTN.",
            ".TOOOOOOOT.",
            ".TOR...ROT.",
            ".TO.O.O.OT.",
            ".TO..O..OT.",
            ".TO..O..OT.",
            ".TO.O.O.OT.",
            ".TOR...ROT.",
            ".TOOOOOOOT.",
            ".NTTTTTTTN.",
        ],
    },
    icon_0021_charm: {
        family: "warm",
        rows: [
            "...........",
            "..RR...RR..",
            ".RPRR.RRRR.",
            ".RPRRRRRRR.",
            ".RRRRRRRRR.",
            "..RRRRRRR..",
            "...RRRRR...",
            "....RRR....",
            ".....R.....",
            "...........",
        ],
    },
    "icon_0037_second-dawn": {
        family: "warm",
        rows: [
            ".....Y.....",
            "..Y..L..Y..",
            "...Y.L.Y...",
            "....YYY....",
            ".YYLYLLLYY.",
            "..YLLLLLY..",
            ".YLLLLLLLY.",
            "YLLLLLLLLLY",
            "TTTTTTTTTTT",
            "...........",
        ],
    },
    icon_0038_absolution: {
        family: "warm",
        rows: [
            ".....Y.....",
            "....YLY....",
            "...YLLLY...",
            "..YLLYLLY..",
            ".YLLLOLLLY.",
            ".LLLOOOLLL.",
            ".LLLLOLLLL.",
            "..LLLOLLL..",
            "...LLLLL...",
            "....LLL....",
        ],
    },
    "icon_0039_rime-aegis": {
        family: "cool",
        rows: [
            "..CCCCCCC..",
            ".CLLCCCCCC.",
            ".CLCCLCCCC.",
            ".CCLLLLLCC.",
            ".CCCCLCCCC.",
            "..CCCLCCC..",
            "..CCCLCCC..",
            "...CCCCC...",
            "....CCC....",
            ".....C.....",
        ],
    },
    icon_0040_verdict: {
        family: "warm",
        rows: [
            "......LLY..",
            ".....LLLYY.",
            "....LLLYYY.",
            "...TLLLYYL.",
            "..Y.TLLLY..",
            "...Y.TLL...",
            "..Y...T....",
            ".Y...T.....",
            "Y...T......",
            "...T.......",
        ],
    },
    icon_0041_entangle: {
        family: "green",
        rows: [
            "......V....",
            "...V.GV.V..",
            "...VVGVV...",
            "....VGV....",
            ".....V...V.",
            "VVV..V..VG.",
            ".GVV.V.VG..",
            "..VV.GVV...",
            ".GVV.VG....",
            "TTTTTTTTTTT",
        ],
    },
    icon_0042_harmony: {
        family: "cool",
        rows: [
            "...U...U...",
            "..ULU.ULU..",
            "..ULU.ULU..",
            "..ULU.ULU..",
            "..ULU.ULU..",
            "...UUUUU...",
            "....ULU....",
            ".....U.....",
            "....ULU....",
            "...UUUUU...",
        ],
    },
    icon_0043_immolate: {
        family: "warm",
        rows: [
            ".....R.....",
            "..R..O..R..",
            "..RO.O.OR..",
            ".RROOLOORR.",
            ".ROYLLLYOR.",
            "ROYL...LYOR",
            "ROYL...LYOR",
            "ROYL...LYOR",
            ".OYL...LYO.",
            "..OL...LO..",
        ],
    },
    icon_0044_undertow: {
        family: "cool",
        rows: [
            ".....CCLLC.",
            "....CLLLLUC",
            "...CLCC..LC",
            "..CLCU...LC",
            ".CLCU...UC.",
            "CLLCU..UC..",
            "CCCU...C...",
            ".UCUC.....C",
            "..UUCC...CU",
            "....UUCCCU.",
        ],
    },
    "icon_0045_searing-ray": {
        family: "warm",
        rows: [
            "........OY.",
            ".......OLLO",
            "..O...OLLO.",
            "...O.OLLO..",
            "....OLLO...",
            "...OLLO....",
            "..OLLO.O...",
            ".OLLO...O..",
            "OLLO.......",
            "LLO........",
        ],
    },
    icon_0046_eruption: {
        family: "warm",
        rows: [
            ".....O.....",
            "..O..Y..O..",
            "...O.Y.O...",
            "....OYO....",
            "...OYYYO...",
            "..ORYYYRO..",
            ".OROYYYOOR.",
            "OR..OYO..RO",
            "...OOYOO...",
            "..OTTTTTO..",
        ],
    },
    "icon_0047_sanguine-pact": {
        family: "warm",
        rows: [
            "..Y.....Y..",
            ".Y...T...Y.",
            "Y...RRR...Y",
            "Y..RLRRR..Y",
            "Y..LRRRR..Y",
            "Y..RRRRR..Y",
            ".Y..RRR..Y.",
            ".Y.......Y.",
            "..Y.....Y..",
            "...YYYYY...",
        ],
    },
    icon_0048_shatter: {
        family: "cool",
        rows: [
            ".....CC....",
            "....CLCC...",
            "....CLC....",
            ".C..CLC....",
            ".LC..L...C.",
            ".LLC.C..LC.",
            "..LCC..CLC.",
            "..CCC.CLCC.",
            "...CL.CCC..",
            "....C..C...",
        ],
    },
    icon_0049_rewind: {
        family: "cool",
        rows: [
            "...CCCCC...",
            "..C.....C..",
            ".C...L...C.",
            "CC..L.L...C",
            "CCC.L.L...C",
            "....L..L..C",
            "...L....L.C",
            "...LLLLLL.C",
            "....LLLL.C.",
            ".....LLLC..",
        ],
    },
    icon_0050_petrify: {
        family: "stone",
        rows: [
            "....PPSS...",
            "...PPASSA..",
            "...PPSSSS..",
            "...WNNNSN..",
            "...PNSSSS..",
            "...PSSSS...",
            "...WPSSNN..",
            "...NPSWNSA.",
            "..PSNNASNA.",
            ".PNNSSNNSN.",
        ],
    },
    "icon_0051_raise-thrall": {
        family: "cool",
        rows: [
            "...LLLLL...",
            "..LLLLLLL..",
            "..L..L..L..",
            "..L.L...L..",
            "...KLAL....",
            "....BLL....",
            "..C..C..C..",
            "..C.UUU.C..",
            ".LCUUUUUCL.",
            "LCCUUUUUCCL",
        ],
    },
    "icon_0052_forked-bolt": {
        family: "cool",
        rows: [
            ".....LL....",
            "....YLLN...",
            "...YLLLLY..",
            "..YLLNLYLL.",
            ".LLN..Y..LL",
            "YY...YY...Y",
            "....YY...YY",
            "Y..YL.....L",
            "...L.......",
            "..L........",
        ],
    },
    "icon_0053_granite-sigil": {
        family: "stone",
        rows: [
            "....APS....",
            "..PPSSSSS..",
            ".APSSYSSSS.",
            ".PPSYYYSNS.",
            ".PSYYSYYSS.",
            ".SSYOSOYSS.",
            ".SSYSSYSSS.",
            ".PSSYSSYSN.",
            ".SSSSSSSSS.",
            "..NNNNNNN..",
        ],
    },
    icon_0054_veilstep: {
        family: "cool",
        rows: [
            "......LLL..",
            ".....ULLL..",
            "..U..BLLL..",
            ".U.U.BLLL..",
            "..U.BLLLL..",
            "...BULLLL..",
            "..U.LLLLL..",
            "...LLLLLL..",
            "..LLLLLL...",
            ".ULLLL.....",
        ],
    },
    "icon_0055_glass-spire": {
        family: "cool",
        rows: [
            ".....C.....",
            "....UCU....",
            "....CLC....",
            "...UC.CU...",
            "...UC.CU...",
            "...C...C...",
            "..UC...CU..",
            "..UC...CU..",
            "..C.....C..",
            ".UCCCCCCCU.",
        ],
    },
    icon_0056_miasma: {
        family: "green",
        rows: [
            "....VVV....",
            "...VVVVV...",
            "..VVVVVVV..",
            ".VVVVVVVVV.",
            ".VVVGVVVVV.",
            ".VVVVVVGVV.",
            "..VVVGVVV..",
            "..VV...VV..",
            "..V....V...",
            ".V....V....",
        ],
    },
    icon_0057_doom: {
        family: "cool",
        rows: [
            ".UU.....UU.",
            ".U.LLLLL.U.",
            "U.LLLLLLL.U",
            "U.L.L.L.L.U",
            "U..LLLLL..U",
            ".U..PLP..U.",
            "..U.LLL.U..",
            "...U.L.U...",
            "....U.U....",
            "..UU...UU..",
        ],
    },
};

export function recomposeIcon(name: string, original: Uint8Array): Uint8Array {
    const data = new Uint8Array(original);
    const paint = (x: number, y: number, rgb?: readonly number[]) => {
        for (let dy = 0; dy < 2; dy++)
            for (let dx = 0; dx < 2; dx++) {
                const at = ((y * 2 + dy) * 32 + x * 2 + dx) * 4;
                data.set(rgb ? [...rgb, 255] : [0, 0, 0, 0], at);
            }
    };
    const art = REDRAWS[name];
    if (art) {
        const frame = FRAMES[art.family];
        if (art.rows.length !== 10 || art.rows.some((row) => row.length !== 11)) {
            throw new Error(`${name}: expected an 11×10 hand-drawn face`);
        }
        for (let x = 1; x <= 13; x++) {
            paint(x, 1, PALETTE[frame.rim[x - 1]]);
            paint(x, 12, PALETTE[frame.rim[x - 1]]);
        }
        const side = "LYPRRRRPYL";
        for (let y = 2; y <= 11; y++) {
            const rim = art.family === "warm" ? side[y - 2] : frame.rim[Math.min(y - 1, 12)];
            paint(1, y, PALETTE[rim]);
            paint(13, y, PALETTE[rim]);
            for (let x = 2; x <= 12; x++) {
                const symbol = art.rows[y - 2][x - 2];
                paint(x, y, PALETTE[symbol === "." ? frame.background : symbol]);
            }
        }
    }
    // The right bevel follows the adjacent face colour, darkened by a fixed
    // factor. It is never an extra column of outline or stretched artwork.
    for (let y = 1; y <= 12; y++) {
        const at = (y * 2 * 32 + 26) * 4;
        paint(
            14,
            y,
            [...data.subarray(at, at + 3)].map((v) => Math.floor(v * SHADOW_FACTOR))
        );
    }
    for (let y = 13; y <= 14; y++)
        for (let x = 1; x <= 14; x++) {
            paint(x, y, PALETTE[FOOTER[y - 13][x]]);
        }
    for (let i = 0; i < 16; i++) {
        paint(i, 0, PALETTE.K);
        paint(i, 15, PALETTE.K);
        paint(0, i, PALETTE.K);
        paint(15, i, PALETTE.K);
    }
    for (const [x, y] of [
        [0, 0],
        [15, 0],
        [0, 15],
        [15, 15],
    ])
        paint(x, y);
    return data;
}
