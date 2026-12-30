import { test } from "@playwright/test";
import { openGame, startNewCharacter } from "./support/biomes";
import { expect, goToBoss } from "./support/bosses";
import { arenaLab, arenaOnMap, centreTile } from "./support/bossArena";
import { tilesApart } from "./support/biomeMap";

// Clear player goals (epic #1150): the Tundra boss, the Winter King (#1159).
// His arena is a hand-made POI at the Tundra's far corner, in place of the
// stand-in clearing the boss system (#1156) finds at runtime. How it looks is
// Chris's call on the concepts and is reviewed by eye; how the Winter King
// fights is the combat epic's (#1177). One scenario per test, tagged with its issue.

test.describe("The Winter King's arena", () => {
    test(
        "#1159 the Tundra map holds the Winter King's hand-made arena at its far corner",
        { tag: "@1159" },
        async ({ request }) => {
            // Given the Tundra map the game ships
            // When we look for its boss arena
            const arena = await arenaOnMap(request, "Tundra");
            // Then there is one, 21 x 21 tiles with its top-left at tile 165,178,
            // between the two south-east lakes
            expect(arena).toEqual({ x: 165, y: 178, width: 21, height: 21 });
        }
    );

    test(
        "#1159 the Winter King's fight happens in that hand-made arena",
        { tag: "@1159" },
        async ({ page, request }) => {
            // Given a new character in town, in a playtest
            await openGame(page);
            await startNewCharacter(page);
            // When they use Progression's "Go to Tundra boss"
            await goToBoss(page, "Tundra");
            // Then the arena they stand in is centred within a tile of the
            // hand-made arena's middle
            const arena = (await arenaOnMap(request, "Tundra"))!;
            const at = await arenaLab(page).arenaTile();
            expect(at).not.toBeNull();
            expect(tilesApart(at!, centreTile(arena))).toBeLessThanOrEqual(1);
        }
    );

    test(
        "#1159 the arena floor is open ground, so the fight has room",
        { tag: "@1159" },
        async ({ page }) => {
            // Given a new character in town, in a playtest
            await openGame(page);
            await startNewCharacter(page);
            // When they reach the Winter King's arena
            await goToBoss(page, "Tundra");
            // Then every tile inside its seal can be stood on: no water, tree,
            // rock, ice or wall breaks up the floor
            expect(await arenaLab(page).arenaOpenGround()).toBe(1);
        }
    );
});
