import { test } from "@playwright/test";
import { enterCombatLab } from "./support/combat";
import { moveScenarios, spawnFoe, type MoveRow } from "./support/signatureMoves";

// Desert and Tundra signature moves (#1173, epic #1167), on the telegraph
// framework (#1170). Values are the combat spec's starting points; Chris
// retunes them with the windup sliders and updates this table.
// Fire rain drops 3 circles, one always centred on the player.

const DESERT_TUNDRA: MoveRow[] = [
    {
        species: "satyr",
        move: "Pipe tune",
        shape: "cone",
        connects: "area",
        windup: 0.8,
        effect: "slow",
        at: 60,
    },
    {
        species: "orc",
        move: "Shield rush",
        shape: "line",
        connects: "body",
        windup: 0.8,
        effect: "knockback",
        at: 80,
    },
    {
        species: "bog-horror",
        move: "Mire",
        shape: "circle",
        connects: "area",
        windup: 1.0,
        effect: "root",
        at: 80,
    },
    {
        species: "devil",
        move: "Fire rain",
        shape: "circle",
        connects: "area",
        zones: 3,
        windup: 1.0,
        effect: "burn",
        at: 120,
    },
    {
        species: "dinosaur",
        move: "Acid spit",
        shape: "fan",
        connects: "projectile",
        windup: 0.8,
        effect: "poison",
        at: 100,
    },
    {
        species: "frost-ninja",
        move: "Shuriken fan",
        shape: "fan",
        connects: "projectile",
        windup: 0.6,
        effect: "slow",
        at: 140,
    },
    {
        species: "hexer",
        move: "Hex circle",
        shape: "circle",
        connects: "area",
        windup: 1.0,
        effect: "weaken",
        at: 140,
    },
];

test.describe("Desert and Tundra signature moves", () => {
    for (const row of DESERT_TUNDRA) moveScenarios(test, 1173, row, enterCombatLab);

    test("#1173 the devil still calls imps", { tag: "@1173" }, async ({ page }) => {
        // Given a devil fighting the player
        await enterCombatLab(page);
        await page.evaluate(() => window.__combatLab!.placeInOpen(500));
        await spawnFoe(page, "devil", 120);
        // Then within 12s it has called an imp, as today
        await page.waitForFunction(() => window.__combatLab!.speciesAlive().includes("imp"), null, {
            timeout: 12_000,
        });
    });
});
