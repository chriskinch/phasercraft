// Prints the progression model (src/lib/progressionSim.ts) for each class:
// furthest safe spot per gear tier, then time per level. `--json` dumps rows.
// Usage: npm run sim:progression [-- --class warrior] [-- --json]

import {
    DEFAULT_SIM_OPTIONS,
    pacing,
    reachByGear,
    simulate,
    type PlayerClass,
} from "../src/lib/progressionSim";
import { CHARACTER_BASE_STATS } from "../src/types/game";

const args = process.argv.slice(2);
const flag = (name: string) => {
    const i = args.indexOf(`--${name}`);
    return i >= 0 ? args[i + 1] : undefined;
};
const classes = (flag("class")?.split(",") ?? Object.keys(CHARACTER_BASE_STATS)) as PlayerClass[];

const MILESTONES = [5, 10, 20, 30, 40, 50, 75, 99];
const fmt = (n: number, d = 1) => n.toFixed(d);

const out: Record<string, unknown> = {};
for (const playerClass of classes) {
    const o = { ...DEFAULT_SIM_OPTIONS, playerClass };
    const reach = reachByGear(o);
    const rows = simulate(o);
    const pace = pacing(o);
    out[playerClass] = { reach, rows, pacing: pace };
    if (args.includes("--json")) continue;

    console.log(`\n== ${playerClass} ==`);
    console.log("gear       furthest safe            hardest?");
    for (const r of reach) {
        const z = r.furthest;
        const where = z ? `${z.biome} ${fmt(z.fraction * 100, 0)}% (Lv ${z.enemyLevel})` : "-";
        console.log(`${r.gear.padEnd(10)} ${where.padEnd(24)} ${r.clearsHardest ? "yes" : "no"}`);
    }
    console.log("Lv  gear       farm              xp/kill kills  min/lv  total h");
    for (const r of rows.filter((r) => MILESTONES.includes(r.level))) {
        const farm = `${r.biome} ${fmt(r.fraction * 100, 0)}% Lv${r.enemyLevel}`;
        console.log(
            `${String(r.level).padEnd(3)} ${r.gear.padEnd(10)} ${farm.padEnd(17)} ${fmt(r.xpPerKill, 0).padStart(7)} ${fmt(r.killsForLevel, 0).padStart(5)} ${fmt(r.minutesForLevel).padStart(7)} ${fmt(r.cumulativeHours).padStart(8)}`
        );
    }
    console.log("milestone                 target  sim     check");
    for (const p of pace)
        console.log(
            `${p.milestone.padEnd(25)} ${`${p.target}h`.padEnd(7)} ${`${fmt(p.hours)}h`.padEnd(7)} ${p.pass ? "PASS" : "FAIL"}`
        );
}
if (args.includes("--json")) console.log(JSON.stringify(out));
