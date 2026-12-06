/**
 * Seal-drop tuning simulation (#1064, docs/specs/scroll-discovery.md → Tuning).
 * Dev-only; prints markdown tables.
 *
 *   npm run seals:sim -- [--runs 1000] [--seed 1064]
 *
 * Uses the game's own spawn weighting (speciesWeights by tier and distance)
 * and seal rolls (rollSealSchool, nextSealPity, sealOffer). Mob seals only:
 * a miniboss seal is always an own school, so it can only help.
 */
import { BIOMES, type BiomeId } from "@scenes/biomes/biomes";
import type { Ascension } from "@/config/classes";
import { ownBaseSchools, speciesScrollSchools } from "@/lib/sealedScrolls";
import { SCROLL_DROP_RATE } from "@/lib/scrollDrops";
import { STARTING_SPELL } from "@/lib/classKits";
import { mulberry32 } from "@/perf/rng";
import type { EnemyType } from "@/types/game";
import type { PlayerName } from "@entities/Player/AssignClass";
import {
    CURRENT_RULES,
    TWO_SCHOOL_CLASSES,
    fairnessSpread,
    learnableSpells,
    oneSwapTables,
    ownSealChance,
    simulateRun,
    speciesShares,
    type SchoolTable,
    type SealRules,
} from "./sealSim";

const arg = (name: string, fallback: number): number => {
    const i = process.argv.indexOf(`--${name}`);
    return i >= 0 ? Number(process.argv[i + 1]) : fallback;
};
const RUNS = arg("runs", 1000);
const SEED = arg("seed", 1064);

interface Subject {
    label: string;
    character: PlayerName;
    ascension: Ascension | null;
}

const SUBJECTS: Subject[] = [
    { label: "Warrior", character: "Warrior", ascension: null },
    { label: "Cleric", character: "Cleric", ascension: null },
    { label: "Ranger", character: "Ranger", ascension: null },
    { label: "Occultist", character: "Occultist", ascension: null },
    { label: "Mage", character: "Mage", ascension: null },
    {
        label: "Paladin (Cleric+Warrior)",
        character: "Cleric",
        ascension: { class: "paladin", second: "Warrior" },
    },
    {
        label: "Necromancer (Occultist×2)",
        character: "Occultist",
        ascension: { class: "necromancer", second: "Occultist" },
    },
];

const BIOME_IDS = Object.keys(BIOMES) as BiomeId[];
const FRACTIONS = [0, 0.25, 0.5, 0.75, 1];
const KILLS_PER_SEAL = 100 / SCROLL_DROP_RATE.mob;

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;
const quantile = (xs: number[], q: number) => {
    const sorted = [...xs].sort((a, b) => a - b);
    return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))]!;
};
const row = (cells: (string | number)[]) => `| ${cells.join(" | ")} |`;
const table = (head: string[], rows: (string | number)[][]) =>
    [row(head), row(head.map(() => "---")), ...rows.map(row)].join("\n");

// Mean own-seal chance over a uniform spread of distances (exact, no pity).
const meanOwnChance = (
    pool: readonly EnemyType[],
    subject: Subject,
    rules: SealRules = CURRENT_RULES,
    schoolsOf = speciesScrollSchools
) => {
    const own = ownBaseSchools(subject.character, subject.ascension);
    const steps = 21;
    let sum = 0;
    for (let i = 0; i < steps; i++) {
        sum += ownSealChance(speciesShares(pool, i / (steps - 1)), own, rules, schoolsOf);
    }
    return sum / steps;
};

const runMany = (subject: Subject, biome: BiomeId, rules: SealRules, seed: number) => {
    const rng = mulberry32(seed);
    const results = Array.from({ length: RUNS }, () =>
        simulateRun(
            {
                character: subject.character,
                ascension: subject.ascension,
                pool: BIOMES[biome].enemies,
                rules,
            },
            rng
        )
    );
    const done = (xs: (number | null)[]) => xs.filter((x): x is number => x !== null);
    return {
        ownShare: mean(results.map((r) => r.ownSeals / r.seals)),
        pityForced: mean(results.map((r) => r.pityForced / r.seals)),
        learnAll: done(results.map((r) => r.learnedAllAt)),
        l3: done(results.map((r) => r.targetL3At)),
    };
};

const out: string[] = [];
const say = (s = "") => out.push(s);

say(`Runs per cell: ${RUNS}, seed ${SEED}. Kills ≈ seals × ${KILLS_PER_SEAL} (mob drop rate).`);
say();

// 1. Forest fairness.
say("### Forest: own-school seal odds by distance (exact, no pity)");
say();
say(
    table(
        ["Class", ...FRACTIONS.map((f) => `d=${f}`), "mean"],
        SUBJECTS.map((s) => {
            const own = ownBaseSchools(s.character, s.ascension);
            return [
                s.label,
                ...FRACTIONS.map((f) =>
                    pct(ownSealChance(speciesShares(BIOMES.forest.enemies, f), own))
                ),
                pct(meanOwnChance(BIOMES.forest.enemies, s)),
            ];
        })
    )
);
say();
say(
    `2-school classes (${TWO_SCHOOL_CLASSES.join(", ")}): worst spread over distances ` +
        `${pct(fairnessSpread(BIOMES.forest.enemies, FRACTIONS))}.`
);
say();

// 2. Main simulation.
say("### Class × biome (simulated, pity carried across drops)");
say();
say(
    `Longest off-class streak is capped at the pity threshold (${CURRENT_RULES.pityThreshold}); ` +
        "every cell reaches it. Pity-forced: share of seals the pity made own-school."
);
say();
say(
    "Learn all: seals until every learnable spell is learned (starting spell given). " +
        "L3: seals until the starting spell gets 9 more L1s. Mean / p90."
);
say();
const mainRows: (string | number)[][] = [];
SUBJECTS.forEach((s, si) => {
    BIOME_IDS.forEach((b, bi) => {
        const r = runMany(s, b, CURRENT_RULES, SEED + si * 10 + bi);
        mainRows.push([
            s.label,
            b,
            pct(r.ownShare),
            pct(r.pityForced),
            `${learnableSpells(s.character, s.ascension).length}`,
            `${mean(r.learnAll).toFixed(0)} / ${quantile(r.learnAll, 0.9)}`,
            STARTING_SPELL[s.character],
            `${mean(r.l3).toFixed(0)} / ${quantile(r.l3, 0.9)}`,
        ]);
    });
});
say(
    table(
        [
            "Class",
            "Biome",
            "Own share",
            "Pity-forced",
            "Spells",
            "Learn all",
            "L3 target",
            "Seals to L3",
        ],
        mainRows
    )
);
say();

// 3. What-ifs: forest, exact own share and simulated learn-all.
const variants: { label: string; rules: SealRules }[] = [
    { label: "current", rules: CURRENT_RULES },
    { label: "wild 10%", rules: { ...CURRENT_RULES, wildChance: 0.1 } },
    { label: "wild 30%", rules: { ...CURRENT_RULES, wildChance: 0.3 } },
    { label: "wild own ×2", rules: { ...CURRENT_RULES, wildOwnWeight: 2 } },
    { label: "pity 3", rules: { ...CURRENT_RULES, pityThreshold: 3 } },
    { label: "pity 5", rules: { ...CURRENT_RULES, pityThreshold: 5 } },
    {
        label: "unlearned 4",
        rules: { ...CURRENT_RULES, offerWeight: { ...CURRENT_RULES.offerWeight, unlearned: 4 } },
    },
    {
        label: "nearMerge 3",
        rules: { ...CURRENT_RULES, offerWeight: { ...CURRENT_RULES.offerWeight, nearMerge: 3 } },
    },
];
const whatIfSubjects = SUBJECTS.filter((s) => ["Occultist", "Warrior", "Mage"].includes(s.label));
say("### What-ifs (forest)");
say();
say("Own share is exact (no pity); learn all / L3 are simulated means.");
say();
say(
    table(
        [
            "Rules",
            ...whatIfSubjects.flatMap((s) => [
                `${s.label} own`,
                `${s.label} learn all`,
                `${s.label} L3`,
            ]),
            "2-school spread",
        ],
        variants.map((v) => [
            v.label,
            ...whatIfSubjects.flatMap((s, si) => {
                const r = runMany(s, "forest", v.rules, SEED + 500 + si);
                return [
                    pct(meanOwnChance(BIOMES.forest.enemies, s, v.rules)),
                    mean(r.learnAll).toFixed(0),
                    mean(r.l3).toFixed(0),
                ];
            }),
            pct(fairnessSpread(BIOMES.forest.enemies, FRACTIONS, undefined, v.rules)),
        ])
    )
);
say();

// 4. Forest table search: best single and double school swaps.
const forest = BIOMES.forest.enemies;
// Only forest-only species, so desert and tundra keep their themes.
const elsewhere = new Set(
    BIOME_IDS.filter((b) => b !== "forest").flatMap((b) => BIOMES[b].enemies)
);
const current: SchoolTable = Object.fromEntries(
    forest.filter((id) => !elsewhere.has(id)).map((id) => [id, speciesScrollSchools(id)])
);
const spreadOf = (t: SchoolTable) =>
    fairnessSpread(forest, FRACTIONS, (id) => t[id] ?? speciesScrollSchools(id));
const ones = oneSwapTables(current).map((c) => ({ ...c, spread: spreadOf(c.table) }));
const twos = ones.flatMap((first) =>
    oneSwapTables(first.table).map((c) => ({
        table: c.table,
        swap: `${first.swap}; ${c.swap}`,
        spread: spreadOf(c.table),
    }))
);
const best = (xs: { swap: string; spread: number; table: SchoolTable }[]) =>
    [...xs].sort((a, b) => a.spread - b.spread).slice(0, 3);
say("### Forest table: best school swaps between forest-only species");
say();
say("Spread: worst gap between 2-school classes' own-seal odds over distances.");
say();
say(
    table(
        ["Swaps", "Spread"],
        [
            ["none (current)", pct(spreadOf(current))],
            ...best(ones).map((c) => [c.swap, pct(c.spread)]),
            ...best(twos).map((c) => [c.swap, pct(c.spread)]),
        ]
    )
);
say();

console.log(out.join("\n"));
