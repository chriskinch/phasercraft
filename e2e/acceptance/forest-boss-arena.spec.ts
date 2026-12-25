import { test } from "@playwright/test";
import { openGame, startNewCharacter } from "./support/biomes";
import { expect, goToBoss } from "./support/bosses";
import { arenaLab, arenaOnMap, centreTile } from "./support/bossArena";
import { tilesApart } from "./support/biomeMap";

// Clear player goals (epic #1150): the Forest boss, Thornmane (#1157). Its
// arena is a hand-made POI at the Forest's far edge, in place of the stand-in
// clearing the boss system (#1156) finds at runtime. How it looks is Chris's
// call on the concepts and is reviewed by eye; how Thornmane fights is the
// combat epic's (#1177). One scenario per test, tagged with its issue.

test.describe("Thornmane's arena", () => {
    test(
        "#1157 the Forest map holds Thornmane's hand-made arena at its far edge",
        { tag: "@1157" },
        async ({ request }) => {
            // Given the Forest map the game ships
            // When we look for its boss arena
            const arena = await arenaOnMap(request, "Forest");
            // Then there is one, 21 x 21 tiles with its top-left at tile 178,148,
            // between the big lake and the east edge
            expect(arena).toEqual({ x: 178, y: 148, width: 21, height: 21 });
        }
    );

    test(
        "#1157 Thornmane's fight happens in that hand-made arena",
        { tag: "@1157" },
        async ({ page, request }) => {
            // Given a new character in town, in a playtest
            await openGame(page);
            await startNewCharacter(page);
            // When they use Progression's "Go to Forest boss"
            await goToBoss(page, "Forest");
            // Then the arena they stand in is centred within a tile of the
            // hand-made arena's middle
            const arena = (await arenaOnMap(request, "Forest"))!;
            const at = await arenaLab(page).arenaTile();
            expect(at).not.toBeNull();
            expect(tilesApart(at!, centreTile(arena))).toBeLessThanOrEqual(1);
        }
    );

    test(
        "#1157 the arena floor is open ground, so the fight has room",
        { tag: "@1157" },
        async ({ page }) => {
            // Given a new character in town, in a playtest
            await openGame(page);
            await startNewCharacter(page);
            // When they reach Thornmane's arena
            await goToBoss(page, "Forest");
            // Then every tile inside its seal can be stood on: no water, tree,
            // rock or wall breaks up the floor
            expect(await arenaLab(page).arenaOpenGround()).toBe(1);
        }
    );
});
