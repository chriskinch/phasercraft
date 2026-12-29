import { test } from "@playwright/test";
import { enterCombatLab, expect, player } from "./support/combat";
import { DUEL_GOLD, moveScenarios, spawnFoe, type MoveRow } from "./support/signatureMoves";

// Forest POI signature moves (#1172, epic #1167), on the telegraph framework
// (#1170). Values are the combat spec's starting points; Chris retunes them
// with the windup sliders and updates this table.

const FOREST_POI: MoveRow[] = [
    {
        species: "thief",
        move: "Smoke and backstab",
        shape: "circle",
        connects: "weapon",
        windup: 0.6,
        effect: "steal",
        at: 60,
    },
    {
        species: "golem",
        move: "Ground slam",
        shape: "cone",
        connects: "weapon",
        windup: 1.0,
        effect: "stun",
        effectSeconds: 0.75,
        at: 80,
    },
    {
        species: "ogre",
        move: "Club sweep",
        shape: "halfCircle",
        connects: "weapon",
        windup: 0.9,
        effect: "knockback",
        at: 60,
    },
    {
        species: "fairy-queen",
        move: "Thorn ring",
        shape: "ring",
        connects: "area",
        windup: 1.0,
        effect: "root",
        at: 130,
    },
    {
        species: "troll",
        move: "Boulder throw",
        shape: "circle",
        connects: "lob",
        windup: 1.1,
        effect: "stun",
        effectSeconds: 0.5,
        at: 140,
    },
    {
        species: "bandit",
        move: "Net",
        shape: "line",
        connects: "projectile",
        windup: 0.7,
        effect: "root",
        effectSeconds: 1.5,
        at: 100,
    },
];

test.describe("Forest POI signature moves", () => {
    for (const row of FOREST_POI) moveScenarios(test, 1172, row, enterCombatLab);
});

test.describe("Thief steals only with its backstab", () => {
    test("#1172 a thief's normal hits take no gold", { tag: "@1172" }, async ({ page }) => {
        // Given a thief fighting the player for 10s (Chris, 2026-12-24: steal only on backstab)
        await enterCombatLab(page);
        await page.evaluate(() => window.__combatLab!.placeInOpen(500));
        await page.evaluate((g) => window.__combatLab!.setGold(g), DUEL_GOLD);
        expect(await page.evaluate(() => window.__combatLab!.playerGold())).toBe(DUEL_GOLD);
        const id = await spawnFoe(page, "thief", 40);
        const startHealth = (await player(page)).health;
        // When we watch its gold and its finished backstabs every frame
        const samples = await page.evaluate(
            ([thief, ms]) =>
                new Promise<{ t: number; gold: number; stabs: number }[]>((resolve) => {
                    const lab = window.__combatLab!;
                    const out: { t: number; gold: number; stabs: number }[] = [];
                    const start = performance.now();
                    const tick = () => {
                        const t = performance.now() - start;
                        const stabs = lab
                            .movesUsed(thief)
                            .filter((m) => m === "Smoke and backstab").length;
                        out.push({ t, gold: lab.playerGold(), stabs });
                        if (t < ms) requestAnimationFrame(tick);
                        else resolve(out);
                    };
                    tick();
                }),
            [id, 10_000] as const
        );
        // Then it has hit the player
        expect((await player(page)).health).toBeLessThan(startHealth);
        // And gold only ever drops within 0.2s of a backstab landing
        for (let i = 1; i < samples.length; i++) {
            if (samples[i]!.gold >= samples[i - 1]!.gold) continue;
            const stabbedNear = samples.some(
                (s, j) =>
                    j > 0 && s.stabs > samples[j - 1]!.stabs && Math.abs(s.t - samples[i]!.t) <= 200
            );
            expect(stabbedNear, `gold dropped at ${Math.round(samples[i]!.t)}ms`).toBe(true);
        }
    });
});
