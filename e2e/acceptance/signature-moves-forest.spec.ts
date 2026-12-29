import { test } from "@playwright/test";
import { enterCombatLab, expect, player, settle } from "./support/combat";
import {
    dashOutOf,
    moveScenarios,
    movesOf,
    setUpDuel,
    spawnFoe,
    type MoveRow,
} from "./support/signatureMoves";
import { waitForTelegraph, waitForTelegraphGone } from "./support/telegraph";

// Forest signature moves (#1171, epic #1167), on the telegraph framework
// (#1170). Values are the combat spec's starting points; Chris retunes them
// with the windup sliders and updates this table with the numbers he locks.

const FOREST: MoveRow[] = [
    {
        species: "imp",
        move: "Fire lance",
        shape: "line",
        connects: "projectile",
        windup: 0.7,
        effect: "burn",
        at: 120,
    },
    {
        species: "gnome",
        move: "Bomb toss",
        shape: "circle",
        connects: "lob",
        windup: 0.9,
        effect: "knockback",
        at: 140,
    },
    {
        species: "ghoul",
        move: "Leap",
        shape: "circle",
        connects: "body",
        windup: 0.7,
        effect: "none",
        at: 100,
    },
    {
        species: "fungiant",
        move: "Spore stomp",
        shape: "circle",
        connects: "area",
        windup: 1.0,
        effect: "slow",
        at: 60,
    },
];

test.describe("Forest signature moves", () => {
    for (const row of FOREST) moveScenarios(test, 1171, row, enterCombatLab);

    test(
        "#1171 a dying fungant swells for 0.8s before its poison blast",
        { tag: "@1171" },
        async ({ page }) => {
            // Given a fungant next to the player, AI frozen
            await enterCombatLab(page);
            await setUpDuel(page);
            const foe = await spawnFoe(page, "fungant", 40);
            // Its Swell lands where it is drawn
            expect((await movesOf(page, foe))[0]).toMatchObject({
                name: "Swell",
                connects: "area",
            });
            const health = (await player(page)).health;
            // When it dies
            await page.evaluate((id) => window.__combatLab!.killEnemy(id), foe);
            // Then a circle zone telegraphs its blast for 0.8s
            const zone = await waitForTelegraph(page, foe);
            expect(zone.shape).toBe("circle");
            expect(zone.coversPlayer).toBe(true);
            expect(zone.windup).toBeCloseTo(0.8, 2);
            await waitForTelegraphGone(page, foe);
            await settle(page, 0.1);
            // And a player who stayed takes damage and is poisoned
            expect((await player(page)).health).toBeLessThan(health);
            expect(await page.evaluate(() => window.__combatLab!.playerEffects())).toContain(
                "poison"
            );
        }
    );

    test(
        "#1171 dashing out of a fungant's swell takes nothing",
        { tag: "@1171" },
        async ({ page }) => {
            // Given a fungant next to the player, swelling as it dies
            await enterCombatLab(page);
            await setUpDuel(page);
            const foe = await spawnFoe(page, "fungant", 40);
            const health = (await player(page)).health;
            await page.evaluate((id) => window.__combatLab!.killEnemy(id), foe);
            // When the player dashes away just before the blast
            await dashOutOf(page, foe);
            await waitForTelegraphGone(page, foe);
            await settle(page, 0.3);
            // Then they take no damage and no poison
            expect((await player(page)).health).toBe(health);
            expect(await page.evaluate(() => window.__combatLab!.playerEffects())).toEqual([]);
        }
    );

    test("#1171 the fungiant still calls fungants", { tag: "@1171" }, async ({ page }) => {
        // Given a fungiant fighting the player
        await enterCombatLab(page);
        await page.evaluate(() => window.__combatLab!.placeInOpen(500));
        await spawnFoe(page, "fungiant", 60);
        // Then within 12s it has called fungants, as today
        await page.waitForFunction(
            () => window.__combatLab!.speciesAlive().includes("fungant"),
            null,
            { timeout: 12_000 }
        );
    });
});
