import { test, expect } from "@playwright/test";
import { onlyPack, openBiome, tilesApart } from "./support/biomeMap";

// Forest POIs (epic #1107). One scenario per child issue, tagged with the issue
// number so a build PR runs only its own scenario. Positions and sizes are the
// issues' own; art and layout are reviewed by eye, not here.

test.describe("Forest points of interest", () => {
    test(
        "#1101 Standing Stones: a golem guards the stone ring",
        { tag: "@1101" },
        async ({ request }) => {
            // Given the forest overworld
            const forest = await openBiome(request, "forest");
            // When the player reaches the standing stones (11×9 at tile 140,55)
            const stones = forest.area(140, 55, 11, 9);
            // Then a lone golem waits at the centre of the ring
            const golem = onlyPack(stones);
            expect(golem.species).toEqual(["golem"]);
            expect(tilesApart(golem.tile, stones.centre)).toBeLessThanOrEqual(2);
            // And it can come on as a miniboss
            expect(golem.minibossChance).toBeGreaterThan(0);
            // And a bonus chest may be found there
            expect(stones.chests).toContainEqual({ size: "small", bonus: true });
        }
    );

    test(
        "#1102 Fallen Keep: bandits and thieves hold the ruin",
        { tag: "@1102" },
        async ({ request }) => {
            // Given the forest overworld
            const forest = await openBiome(request, "forest");
            // When the player reaches the fallen keep (12×9 at tile 105,90)
            const keep = forest.area(105, 90, 12, 9);
            // Then one pack of bandits and thieves holds it
            expect([...onlyPack(keep).species].sort()).toEqual(["bandit", "thief"]);
            // And a bonus chest may be found there
            expect(keep.chests).toContainEqual({ size: "small", bonus: true });
        }
    );

    test(
        "#1103 Fairy Ring: fairies dance, sometimes led by their queen",
        { tag: "@1103" },
        async ({ request }) => {
            // Given the forest overworld
            const forest = await openBiome(request, "forest");
            // When the player reaches the fairy ring (11×9 at tile 73,43)
            const ring = forest.area(73, 43, 11, 9);
            // Then a pack of fairies is there
            const fairies = onlyPack(ring);
            expect(fairies.species).toEqual(["fairy"]);
            // And in 20% of runs the Fairy Queen leads them
            expect(fairies.leader).toBe("fairy-queen");
            expect(fairies.leaderChance).toBe(0.2);
            // And a bonus chest may be found there
            expect(ring.chests).toContainEqual({ size: "small", bonus: true });
        }
    );

    test(
        "#1104 Giant's Mushroom Grove: a fungiant leads a fungant swarm",
        { tag: "@1104" },
        async ({ request }) => {
            // Given the forest overworld
            const forest = await openBiome(request, "forest");
            // When the player reaches the mushroom grove (12×9 at tile 45,125)
            const grove = forest.area(45, 125, 12, 9);
            // Then a swarm of fungants is there
            const swarm = onlyPack(grove);
            expect(swarm.species).toEqual(["fungant"]);
            // And a fungiant always leads it
            expect(swarm.leader).toBe("fungiant");
            expect(swarm.leaderChance).toBe(1);
            // And a bonus chest may be found there
            expect(grove.chests).toContainEqual({ size: "small", bonus: true });
        }
    );

    test(
        "#1105 Ogre Midden: an ogre and a troll guard the camp",
        { tag: "@1105" },
        async ({ request }) => {
            // Given the forest overworld
            const forest = await openBiome(request, "forest");
            // When the player reaches the ogre midden (12×9 at tile 149,154)
            const midden = forest.area(149, 154, 12, 9);
            // Then one pack of ogres and trolls guards it
            expect([...onlyPack(midden).species].sort()).toEqual(["ogre", "troll"]);
            // And a bonus chest may be found there
            expect(midden.chests).toContainEqual({ size: "small", bonus: true });
        }
    );

    test(
        "#1106 Forgotten Hoard: a large chest lies unguarded",
        { tag: "@1106" },
        async ({ request }) => {
            // Given the forest overworld
            const forest = await openBiome(request, "forest");
            // When the player reaches the forgotten hoard (11×9 at tile 120,130)
            const hoard = forest.area(120, 130, 11, 9);
            // Then a large chest is there every run
            expect(hoard.chests).toContainEqual({ size: "large", bonus: false });
            // And no pack ambushes the player
            expect(hoard.packs).toHaveLength(0);
            // And a bonus chest may be found there
            expect(hoard.chests).toContainEqual({ size: "small", bonus: true });
        }
    );
});
