import { test } from "@playwright/test";
import { openGame, startNewCharacter } from "./support/biomes";
import { expect, goToBoss } from "./support/bosses";
import { arenaLab, arenaOnMap, centreTile } from "./support/bossArena";
import { tilesApart } from "./support/biomeMap";

// Clear player goals (epic #1150): the Desert boss, the Dune Wyrm (#1158). Its
// arena is a hand-made POI at the Desert's far edge, in place of the stand-in
// clearing the boss system (#1156) finds at runtime. How it looks is Chris's
// call on the concepts and is reviewed by eye; how the Dune Wyrm fights is the
// combat epic's (#1177). One scenario per test, tagged with its issue.

test.describe("The Dune Wyrm's arena", () => {
    test(
        "#1158 the Desert map holds the Dune Wyrm's hand-made arena at its far edge",
        { tag: "@1158" },
        async ({ request }) => {
            // Given the Desert map the game ships
            // When we look for its boss arena
            const arena = await arenaOnMap(request, "Desert");
            // Then there is one, 19 x 19 tiles with its top-left at tile 177,167,
            // in the far south-east corner, across the map from the start
            expect(arena).toEqual({ x: 177, y: 167, width: 19, height: 19 });
        }
    );

    test(
        "#1158 the Dune Wyrm's fight happens in that hand-made arena",
        { tag: "@1158" },
        async ({ page, request }) => {
            // Given a new character in town, in a playtest
            await openGame(page);
            await startNewCharacter(page);
            // When they use Progression's "Go to Desert boss"
            await goToBoss(page, "Desert");
            // Then the arena they stand in is centred within a tile of the
            // hand-made arena's middle
            const arena = (await arenaOnMap(request, "Desert"))!;
            const at = await arenaLab(page).arenaTile();
            expect(at).not.toBeNull();
            expect(tilesApart(at!, centreTile(arena))).toBeLessThanOrEqual(1);
        }
    );

    test(
        "#1158 the arena floor is open ground, so the fight has room",
        { tag: "@1158" },
        async ({ page }) => {
            // Given a new character in town, in a playtest
            await openGame(page);
            await startNewCharacter(page);
            // When they reach the Dune Wyrm's arena
            await goToBoss(page, "Desert");
            // Then every tile inside its seal can be stood on: the quicksand
            // and sinkholes are walkable, and no water, cactus, rock or wall
            // breaks up the floor
            expect(await arenaLab(page).arenaOpenGround()).toBe(1);
        }
    );
});
