import { test } from "@playwright/test";
import {
    COMPASS,
    dieWithCoins,
    expect,
    expectMinimised,
    goalLine,
    loadCharacter,
    MILESTONES,
    newCharacterInTown,
    setMilestones,
    travelTo,
    upTo,
} from "./support/goalLine";

// Clear player goals (epic #1150): the HUD goal line (#1160). One line under
// the level names the player's top goal. The first that applies wins:
//   1. a haul waiting to be recovered
//   2. from level 45 until ascended, the altar
//   3. the quest board's next unpaid milestone (a boss milestone names the
//      boss and its direction; a met one says to claim it)
//   4. the next boss not yet killed
// With none left the line is hidden. Tapping it minimises it to a small tab,
// and tapping the tab opens it. Players are never shown an area level.

test.describe("Goal line: quest milestones", () => {
    test(
        "#1160 a new character is pointed at the first milestone",
        { tag: "@1160" },
        async ({ page }) => {
            // Given a brand-new character in town
            await newCharacterInTown(page);
            // When they look at the HUD
            // Then the goal line names milestone 1 with its progress
            await expect(goalLine(page)).toHaveText(`${MILESTONES[0]} (0/10)`);
        }
    );

    test("#1160 an uncounted milestone shows just its name", { tag: "@1160" }, async ({ page }) => {
        // Given a character whose milestone 1 is paid
        await newCharacterInTown(page);
        await setMilestones(page, [1], "paid");
        // When they look at the HUD
        // Then the goal line names milestone 2, with no count
        await expect(goalLine(page)).toHaveText(MILESTONES[1]);
    });

    test(
        "#1160 a met but unpaid milestone sends the player to the board",
        { tag: "@1160" },
        async ({ page }) => {
            // Given a character in town
            await newCharacterInTown(page);
            // When their first milestone becomes done
            await setMilestones(page, [1], "done");
            // Then the goal line changes, without a reload, to claiming it
            await expect(goalLine(page)).toHaveText("Claim your reward at the quest board");
        }
    );

    test(
        "#1160 a milestone done early does not skip the ladder",
        { tag: "@1160" },
        async ({ page }) => {
            // Given milestone 4 is done while 1 to 3 are open
            await newCharacterInTown(page);
            await setMilestones(page, [4], "done");
            // When they look at the HUD
            // Then the goal line still names milestone 1
            await expect(goalLine(page)).toHaveText(`${MILESTONES[0]} (0/10)`);
        }
    );

    test(
        "#1160 a boss milestone names the boss and where it waits",
        { tag: "@1160" },
        async ({ page }) => {
            // Given a character whose milestones 1 to 9 are paid
            await newCharacterInTown(page);
            await setMilestones(page, upTo(9), "paid");
            // When they look at the HUD
            // Then the goal line names the Forest boss and its compass direction
            await expect(goalLine(page)).toHaveText(
                new RegExp(`^Defeat the Thornmane, far ${COMPASS} in the Forest$`)
            );
        }
    );

    test(
        "#1160 the Desert boss milestone names the Dune Wyrm",
        { tag: "@1160" },
        async ({ page }) => {
            // Given a character with the Desert open and milestones 1 to 11 paid
            await loadCharacter(page, {
                level: 30,
                unlocked: ["forest", "desert"],
                bossKills: { forest: 1 },
            });
            await setMilestones(page, upTo(11), "paid");
            // When they look at the HUD
            // Then the goal line names the Desert boss and its compass direction
            await expect(goalLine(page)).toHaveText(
                new RegExp(`^Defeat the Dune Wyrm, far ${COMPASS} in the Desert$`)
            );
        }
    );
});

test.describe("Goal line: bosses and the altar", () => {
    test(
        "#1160 with every milestone paid, the next living boss is the goal",
        { tag: "@1160" },
        async ({ page }) => {
            // Given a level 20 character with every milestone paid but no boss killed
            await loadCharacter(page, { level: 20 });
            await setMilestones(page, upTo(14), "paid");
            // When they look at the HUD
            // Then the goal line names the Forest boss
            await expect(goalLine(page)).toHaveText(
                new RegExp(`^Defeat the Thornmane, far ${COMPASS} in the Forest$`)
            );
        }
    );

    test("#1160 below level 45 the altar is not the goal", { tag: "@1160" }, async ({ page }) => {
        // Given a level 44 character on milestone 13
        await loadCharacter(page, {
            level: 44,
            unlocked: ["forest", "desert", "tundra"],
            bossKills: { forest: 1, desert: 1 },
        });
        await setMilestones(page, upTo(12), "paid");
        // When they look at the HUD
        // Then the goal line names milestone 13
        await expect(goalLine(page)).toContainText(MILESTONES[12]);
    });

    test(
        "#1160 from level 45 the altar leads the milestones",
        { tag: "@1160" },
        async ({ page }) => {
            // Given a level 45 character on milestone 13, not ascended
            await loadCharacter(page, {
                level: 45,
                unlocked: ["forest", "desert", "tundra"],
                bossKills: { forest: 1, desert: 1 },
            });
            await setMilestones(page, upTo(12), "paid");
            // When they look at the HUD
            // Then the goal line points at level 50 and the altar
            await expect(goalLine(page)).toHaveText("Reach level 50, then ascend at the altar");
        }
    );

    test("#1160 at level 50 the goal is to ascend", { tag: "@1160" }, async ({ page }) => {
        // Given a level 50 character who has not ascended
        await loadCharacter(page, {
            level: 50,
            unlocked: ["forest", "desert", "tundra"],
            bossKills: { forest: 1, desert: 1 },
        });
        // When they look at the HUD
        // Then the goal line says to ascend at the altar
        await expect(goalLine(page)).toHaveText("Ascend at the altar");
    });

    test(
        "#1160 after ascending the altar is no longer the goal",
        { tag: "@1160" },
        async ({ page }) => {
            // Given an ascended level 50 character on milestone 13
            await loadCharacter(page, {
                level: 50,
                unlocked: ["forest", "desert", "tundra"],
                bossKills: { forest: 1, desert: 1 },
                ascended: true,
            });
            await setMilestones(page, upTo(12), "paid");
            // When they look at the HUD
            // Then the goal line names milestone 13
            await expect(goalLine(page)).toContainText(MILESTONES[12]);
        }
    );

    test(
        "#1160 with nothing left to do the goal line is hidden",
        { tag: "@1160" },
        async ({ page }) => {
            // Given an ascended character with every boss killed and every milestone paid
            await loadCharacter(page, {
                level: 50,
                unlocked: ["forest", "desert", "tundra"],
                bossKills: { forest: 1, desert: 1, tundra: 1 },
                ascended: true,
            });
            await setMilestones(page, upTo(14), "paid");
            // When they look at the HUD
            // Then there is no goal line
            await expect(goalLine(page)).toBeHidden();
        }
    );
});

test.describe("Goal line: a waiting haul", () => {
    test(
        "#1160 a haul waiting in a biome comes before everything",
        { tag: "@1160" },
        async ({ page }) => {
            // Given a level 50 character, not ascended, with a met milestone
            await loadCharacter(page, {
                level: 50,
                unlocked: ["forest", "desert", "tundra"],
                bossKills: { forest: 1, desert: 1 },
            });
            await setMilestones(page, [1], "done");
            // When they die in the Forest carrying coins picked up there
            await travelTo(page, "forest");
            await dieWithCoins(page, 100);
            // Then, back in town, the goal line says to recover the haul
            await expect(goalLine(page)).toHaveText("Recover your haul in the Forest");
        }
    );

    test("#1160 the haul goal shows in the biome too", { tag: "@1160" }, async ({ page }) => {
        // Given a new character with a Forest haul waiting
        await newCharacterInTown(page);
        await travelTo(page, "forest");
        await dieWithCoins(page, 100);
        // When they go back into the Forest
        await travelTo(page, "forest");
        // Then the goal line still says to recover the haul
        await expect(goalLine(page)).toHaveText("Recover your haul in the Forest");
    });
});

test.describe("Goal line: minimising it", () => {
    test("#1160 tapping the goal line minimises it", { tag: "@1160" }, async ({ page }) => {
        // Given a new character whose goal line is open
        await newCharacterInTown(page);
        await expect(goalLine(page)).toHaveText(`${MILESTONES[0]} (0/10)`);
        const open = (await goalLine(page).boundingBox())!;
        // When they tap it
        await goalLine(page).click();
        // Then it shrinks to a small tab that no longer names the goal
        await expectMinimised(page);
        const tab = (await goalLine(page).boundingBox())!;
        expect(tab.width).toBeLessThan(open.width / 2);
    });

    test("#1160 tapping the tab opens the goal line again", { tag: "@1160" }, async ({ page }) => {
        // Given a minimised goal line
        await newCharacterInTown(page);
        await goalLine(page).click();
        await expectMinimised(page);
        // When they tap the tab
        await goalLine(page).click();
        // Then the goal shows again
        await expect(goalLine(page)).toHaveText(`${MILESTONES[0]} (0/10)`);
    });

    test(
        "#1160 a minimised goal line stays minimised on a trip",
        { tag: "@1160" },
        async ({ page }) => {
            // Given a minimised goal line in town
            await newCharacterInTown(page);
            await goalLine(page).click();
            // When they enter the Forest
            await travelTo(page, "forest");
            // Then it is still minimised
            await expectMinimised(page);
        }
    );

    test(
        "#1160 a minimised goal line marks a changed goal until it is opened",
        { tag: "@1160" },
        async ({ page }) => {
            // Given a minimised goal line with nothing new
            await newCharacterInTown(page);
            await goalLine(page).click();
            await expect(goalLine(page)).toHaveAccessibleName("Show goal");
            // When the goal changes
            await setMilestones(page, [1], "done");
            // Then it stays minimised and is marked as new
            await expectMinimised(page);
            await expect(goalLine(page)).toHaveAccessibleName("Show new goal");
            // And opening it shows the new goal and clears the mark
            await goalLine(page).click();
            await expect(goalLine(page)).toHaveText("Claim your reward at the quest board");
            await goalLine(page).click();
            await expect(goalLine(page)).toHaveAccessibleName("Show goal");
        }
    );
});

test.describe("Goal line: for every player", () => {
    test("#1160 the goal line shows without God mode", { tag: "@1160" }, async ({ page }) => {
        // Given God mode is off
        // When a brand-new character starts in town
        await newCharacterInTown(page, false);
        // Then the goal line names milestone 1
        await expect(goalLine(page)).toHaveText(`${MILESTONES[0]} (0/10)`);
    });

    test("#1160 the HUD never shows an area level", { tag: "@1160" }, async ({ page }) => {
        // Given a character with milestones 1 to 9 paid
        await newCharacterInTown(page);
        await setMilestones(page, upTo(9), "paid");
        // When they enter the Forest
        await travelTo(page, "forest");
        // Then neither the goal line nor anything near it shows an area level
        await expect(goalLine(page)).toBeVisible();
        await expect(page.getByText(/area\s*(lv|level)/i)).toHaveCount(0);
    });
});
