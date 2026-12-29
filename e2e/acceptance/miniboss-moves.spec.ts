import { test } from "@playwright/test";
import { distance, enterCombatLab, expect, player } from "./support/combat";
import { movesOf, setUpDuel, spawnFoe, triggerMove, type Connects } from "./support/signatureMoves";
import { enemy, waitForTelegraph, waitForTelegraphGone } from "./support/telegraph";

// Miniboss extra moves (#1176, epic #1167). A miniboss keeps its species'
// move (windup x0.9, damage 1.5x the normal species move: Chris, 2026-12-24)
// and adds one move from the shared pool. Plain species get the pool move
// only. Picks agreed with Chris on 2026-12-24.

type PoolMove = "Ground slam" | "Charge" | "Call 2 adds" | "Thorn ring" | "Blink";

const EXTRA: Record<string, PoolMove> = {
    boar: "Ground slam",
    imp: "Call 2 adds",
    gnome: "Charge",
    ghoul: "Thorn ring",
    fungant: "Call 2 adds",
    fungiant: "Charge",
    thief: "Blink",
    golem: "Charge",
    ogre: "Ground slam",
    "fairy-queen": "Call 2 adds",
    troll: "Ground slam",
    bandit: "Call 2 adds",
    satyr: "Charge",
    orc: "Ground slam",
    "bog-horror": "Thorn ring",
    devil: "Thorn ring",
    dinosaur: "Charge",
    "frost-ninja": "Blink",
    hexer: "Call 2 adds",
    skeleton: "Ground slam",
    slime: "Ground slam",
    "baby-ghoul": "Charge",
    "gel-slime": "Call 2 adds",
    bonecaller: "Call 2 adds",
    egbert: "Thorn ring",
    fairy: "Thorn ring",
};
// How each pool move connects (see Connects in support/signatureMoves.ts);
// Call 2 adds puts down no zone.
const POOL_CONNECTS: Record<PoolMove, Connects | null> = {
    "Ground slam": "weapon",
    Charge: "body",
    "Thorn ring": "area",
    Blink: "weapon",
    "Call 2 adds": null,
};

const PLAIN = ["skeleton", "slime", "baby-ghoul", "gel-slime", "bonecaller", "egbert", "fairy"];

test.describe("Miniboss extra moves", () => {
    test("#1176 every miniboss gets its agreed pool move", { tag: "@1176" }, async ({ page }) => {
        // Given God mode, AI frozen
        await enterCombatLab(page);
        await setUpDuel(page);
        for (const [species, extra] of Object.entries(EXTRA)) {
            // When a <species> miniboss spawns
            const id = await spawnFoe(page, species, 200, true);
            const moves = await movesOf(page, id);
            // Then its pool move is the agreed one, and a plain species has only that
            expect(
                moves.filter((m) => m.pool).map((m) => m.name),
                species
            ).toEqual([extra]);
            // And it connects the agreed way
            const extraMove = moves.find((m) => m.pool);
            const way = POOL_CONNECTS[extra];
            if (way) expect(extraMove?.connects, species).toBe(way);
            expect(moves.length, species).toBe(PLAIN.includes(species) ? 1 : 2);
            await page.evaluate((i) => window.__combatLab!.killEnemy(i), id);
        }
    });

    test(
        "#1176 a golem miniboss uses both its moves in a fight",
        { tag: "@1176" },
        async ({ page }) => {
            // Given a golem miniboss fighting the player
            await enterCombatLab(page);
            await page.evaluate(() => window.__combatLab!.placeInOpen(500));
            const id = await spawnFoe(page, "golem", 80, true);
            // Then within 40s it has used Ground slam and Charge
            await page.waitForFunction(
                (i) => {
                    const used = window.__combatLab!.movesUsed(i);
                    return used.includes("Ground slam") && used.includes("Charge");
                },
                id,
                { timeout: 40_000 }
            );
        }
    );

    test("#1176 a skeleton miniboss uses its one pool move", { tag: "@1176" }, async ({ page }) => {
        // Given a skeleton miniboss fighting the player
        await enterCombatLab(page);
        await page.evaluate(() => window.__combatLab!.placeInOpen(500));
        const id = await spawnFoe(page, "skeleton", 80, true);
        // Then within 25s it has used Ground slam
        await page.waitForFunction(
            (i) => window.__combatLab!.movesUsed(i).includes("Ground slam"),
            id,
            { timeout: 25_000 }
        );
    });

    test(
        "#1176 a miniboss's species move winds up 10% faster",
        { tag: "@1176" },
        async ({ page }) => {
            // Given a normal golem and a golem miniboss
            await enterCombatLab(page);
            await setUpDuel(page);
            const normal = (await movesOf(page, await spawnFoe(page, "golem", 200)))[0]!;
            const boss = await spawnFoe(page, "golem", 300, true);
            const promoted = (await movesOf(page, boss)).find((m) => !m.pool)!;
            // Then the miniboss's Ground slam has 0.9x the windup
            expect(promoted.name).toBe(normal.name);
            expect(promoted.windup).toBeCloseTo(normal.windup * 0.9, 2);
            // And its telegraph shows that windup
            await triggerMove(page, boss, promoted.name);
            expect((await waitForTelegraph(page, boss)).windup).toBeCloseTo(normal.windup * 0.9, 2);
        }
    );

    test(
        "#1176 a miniboss's species move hits 1.5x as hard",
        { tag: "@1176" },
        async ({ page }) => {
            // Given a normal troll and a troll miniboss
            await enterCombatLab(page);
            await setUpDuel(page);
            const normal = (await movesOf(page, await spawnFoe(page, "troll", 200)))[0]!;
            const boss = await spawnFoe(page, "troll", 300, true);
            const promoted = (await movesOf(page, boss)).find((m) => !m.pool)!;
            // Then the miniboss's Boulder throw deals 1.5x the normal one
            expect(promoted.damage).toBeGreaterThanOrEqual(Math.floor(normal.damage * 1.5) - 1);
            expect(promoted.damage).toBeLessThanOrEqual(Math.ceil(normal.damage * 1.5) + 1);
        }
    );

    test(
        "#1176 a thief miniboss blinks behind the player, then strikes",
        { tag: "@1176" },
        async ({ page }) => {
            // Given a thief miniboss 150px east of the player, AI frozen
            await enterCombatLab(page);
            const start = await setUpDuel(page);
            const id = await spawnFoe(page, "thief", 150, true);
            const health = (await player(page)).health;
            // When it uses Blink
            await triggerMove(page, id, "Blink");
            const zone = await waitForTelegraph(page, id);
            // Then it is now west of the player (behind them), close by
            const at = (await enemy(page, id))!;
            expect(at.x).toBeLessThan(start.x);
            expect(distance(at, start)).toBeLessThan(80);
            // And a circle on the player fills before the hit lands
            expect(zone).toMatchObject({ shape: "circle", coversPlayer: true });
            await waitForTelegraphGone(page, id);
            expect((await player(page)).health).toBeLessThan(health);
        }
    );
});
