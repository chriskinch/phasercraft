import { test } from "@playwright/test";
import { expect, openGame, openProgression, startInTown } from "./support/progression";
import { arriveIn, dieAndRestart, goTo, haul } from "./support/haul";

// Death drops the trip's haul (goals epic #1150, issue #1164). One scenario per
// test, tagged with its issue. A trip starts at the gate and ends back in town
// (banked) or with a death (dropped as a satchel where the player fell).

test.beforeEach(async ({ page }) => {
    await openGame(page);
    await startInTown(page);
    await arriveIn(page, "town");
});

test.describe("What a death drops", () => {
    test(
        "#1164 dying drops the coins and items gained this trip, and keeps what you left town with",
        { tag: "@1164" },
        async ({ page }) => {
            // Given the player left town with what they own
            const before = await haul(page, "belongings");
            await goTo(page, "forest");
            // And picked up 100 coins, 2 gear pieces and 3 parts on the trip
            await haul(page, "pickUp", { coins: 100, gear: 2, parts: 3 });
            const fell = await haul(page, "player");
            // When they die
            await dieAndRestart(page);
            // Then they are back in town with exactly what they left with
            const after = await haul(page, "belongings");
            expect(after.coins).toBe(before.coins);
            expect(after.bagGear).toEqual(before.bagGear);
            expect(after.otherItems).toBe(before.otherItems);
            // And a satchel with the trip's haul waits where they fell
            const satchel = await haul(page, "satchel");
            expect(satchel).toMatchObject({ biome: "forest", coins: 100, items: 5 });
            expect(Math.hypot(satchel!.x - fell.x, satchel!.y - fell.y)).toBeLessThan(40);
        }
    );

    test("#1164 gear equipped on the trip is kept on death", { tag: "@1164" }, async ({ page }) => {
        // Given the player picked up a gear piece on the trip and equipped it
        await goTo(page, "forest");
        const [piece] = await haul(page, "pickUp", { gear: 1 });
        await haul(page, "equip", piece!);
        // When they die
        await dieAndRestart(page);
        // Then the piece is still equipped
        expect((await haul(page, "belongings")).equippedGear).toContain(piece);
        // And nothing was dropped, as nothing else was gained
        expect(await haul(page, "satchel")).toBeNull();
    });

    test("#1164 XP and levels are kept on death", { tag: "@1164" }, async ({ page }) => {
        // Given the player gained XP on the trip
        await goTo(page, "forest");
        await haul(page, "gainXp", 500);
        const gained = await haul(page, "belongings");
        // When they die
        await dieAndRestart(page);
        // Then their XP and level are unchanged
        const after = await haul(page, "belongings");
        expect(after.xp).toBe(gained.xp);
        expect(after.level).toBe(gained.level);
    });

    test(
        "#1164 a death with nothing gained drops no satchel and marks no skull",
        { tag: "@1164" },
        async ({ page }) => {
            // Given the player gained nothing on the trip
            await goTo(page, "forest");
            // When they die
            await dieAndRestart(page);
            // Then no satchel waits
            expect(await haul(page, "satchel")).toBeNull();
            // And the Forest minimap has no skull on the next trip
            await goTo(page, "forest");
            expect(await haul(page, "minimapHaulIcon")).toBeNull();
        }
    );

    test(
        "#1164 a second death with nothing gained clears the old satchel and its skull",
        { tag: "@1164" },
        async ({ page }) => {
            // Given a satchel of 100 coins waits in the Forest, marked with a skull
            await goTo(page, "forest");
            await haul(page, "pickUp", { coins: 100 });
            await dieAndRestart(page);
            await goTo(page, "forest");
            expect(await haul(page, "minimapHaulIcon")).toBe("skull");
            // When the player dies there again with nothing gained
            await dieAndRestart(page);
            // Then no satchel waits
            expect(await haul(page, "satchel")).toBeNull();
            // And the Forest minimap has no skull on the next trip
            await goTo(page, "forest");
            expect(await haul(page, "minimapHaulIcon")).toBeNull();
        }
    );

    test("#1164 dying in the ascension trial loses nothing", { tag: "@1164" }, async ({ page }) => {
        // Given the player picked up 50 coins and 2 parts in the trial arena
        const before = await haul(page, "belongings");
        await haul(page, "enterTrial");
        await arriveIn(page, "trial");
        await haul(page, "pickUp", { coins: 50, parts: 2 });
        // When they die there
        await dieAndRestart(page);
        // Then they keep everything and no satchel is dropped
        const after = await haul(page, "belongings");
        expect(after.coins).toBe(before.coins + 50);
        expect(after.otherItems).toBe(before.otherItems + 2);
        expect(await haul(page, "satchel")).toBeNull();
    });
});

test.describe("Banking", () => {
    test("#1164 returning to town banks the haul", { tag: "@1164" }, async ({ page }) => {
        // Given the player picked up 100 coins and 2 parts on a trip
        const before = await haul(page, "belongings");
        await goTo(page, "forest");
        await haul(page, "pickUp", { coins: 100, parts: 2 });
        // When they go back to town
        await goTo(page, "town");
        // And then die on their next trip
        await goTo(page, "forest");
        await dieAndRestart(page);
        // Then the banked coins and parts are still theirs
        const after = await haul(page, "belongings");
        expect(after.coins).toBe(before.coins + 100);
        expect(after.otherItems).toBe(before.otherItems + 2);
        expect(await haul(page, "satchel")).toBeNull();
    });
});

test.describe("Recovering the satchel", () => {
    test(
        "#1164 walking over the satchel gives the haul back",
        { tag: "@1164" },
        async ({ page }) => {
            // Given a satchel of 100 coins and 3 parts waits in the Forest
            const before = await haul(page, "belongings");
            await goTo(page, "forest");
            await haul(page, "pickUp", { coins: 100, parts: 3 });
            await dieAndRestart(page);
            const satchel = (await haul(page, "satchel"))!;
            // When the player goes back and walks over it
            await goTo(page, "forest");
            await haul(page, "moveTo", satchel);
            // Then the coins and parts are theirs again and the satchel is gone
            await expect
                .poll(async () => (await haul(page, "belongings")).coins)
                .toBe(before.coins + 100);
            expect((await haul(page, "belongings")).otherItems).toBe(before.otherItems + 3);
            expect(await haul(page, "satchel")).toBeNull();
        }
    );

    test(
        "#1164 a recovered haul is at risk again until banked",
        { tag: "@1164" },
        async ({ page }) => {
            // Given the player recovered a 100-coin satchel on this trip
            const before = await haul(page, "belongings");
            await goTo(page, "forest");
            await haul(page, "pickUp", { coins: 100 });
            await dieAndRestart(page);
            const first = (await haul(page, "satchel"))!;
            await goTo(page, "forest");
            await haul(page, "moveTo", first);
            await expect.poll(async () => (await haul(page, "satchel")) === null).toBe(true);
            // When they die again before reaching town
            await dieAndRestart(page);
            // Then the 100 coins are in the new satchel, not in their purse
            expect((await haul(page, "belongings")).coins).toBe(before.coins);
            expect(await haul(page, "satchel")).toMatchObject({ coins: 100 });
        }
    );

    test(
        "#1164 dying again before recovering replaces the old satchel",
        { tag: "@1164" },
        async ({ page }) => {
            // Given a satchel of 100 coins waits in the Forest
            await goTo(page, "forest");
            await haul(page, "pickUp", { coins: 100 });
            await dieAndRestart(page);
            // When the player dies on the next trip having gained 30 coins
            await goTo(page, "forest");
            await haul(page, "pickUp", { coins: 30 });
            await dieAndRestart(page);
            // Then only the new 30-coin satchel waits; the 100 coins are lost
            expect(await haul(page, "satchel")).toMatchObject({ coins: 30 });
        }
    );
});

test.describe("One chance", () => {
    test(
        "#1164 a trip to another biome leaves the satchel waiting",
        { tag: "@1164" },
        async ({ page }) => {
            // Given a character with the Desert open, and a satchel of 100 coins in the Forest
            await haul(page, "startPlaytest");
            await haul(page, "applyPreset", "desert-start");
            await goTo(page, "forest");
            await haul(page, "pickUp", { coins: 100 });
            await dieAndRestart(page);
            // When the player makes a trip to the Desert and comes home
            await goTo(page, "desert");
            await goTo(page, "town");
            // Then the Forest satchel still waits
            expect(await haul(page, "satchel")).toMatchObject({ biome: "forest", coins: 100 });
        }
    );

    test(
        "#1164 leaving the satchel's biome without it loses it",
        { tag: "@1164" },
        async ({ page }) => {
            // Given a satchel of 100 coins waits in the Forest
            const before = await haul(page, "belongings");
            await goTo(page, "forest");
            await haul(page, "pickUp", { coins: 100 });
            await dieAndRestart(page);
            // When the player goes back to the Forest and returns to town without it
            await goTo(page, "forest");
            await goTo(page, "town");
            // Then the satchel is gone, and so are its coins
            expect(await haul(page, "satchel")).toBeNull();
            expect((await haul(page, "belongings")).coins).toBe(before.coins);
        }
    );
});

// The minimap's skull is the only hint of where the haul lies: no text says it.
test.describe("Finding the satchel", () => {
    test(
        "#1164 a skull marks the satchel on its biome's minimap",
        { tag: "@1164" },
        async ({ page }) => {
            // Given no satchel waits, so the Forest minimap marks none
            await goTo(page, "forest");
            expect(await haul(page, "minimapHaulIcon")).toBeNull();
            // And the player dies there with 50 coins gained
            await haul(page, "pickUp", { coins: 50 });
            await dieAndRestart(page);
            // When the player enters the Forest again
            await goTo(page, "forest");
            // Then its minimap marks the satchel with a skull
            expect(await haul(page, "minimapHaulIcon")).toBe("skull");
        }
    );

    test(
        "#1164 the biome picker says nothing about a waiting haul",
        { tag: "@1164" },
        async ({ page }) => {
            // Given a satchel of 340 coins and 12 items waits in the Forest
            await goTo(page, "forest");
            await haul(page, "pickUp", { coins: 340, gear: 2, parts: 10 });
            await dieAndRestart(page);
            expect(await haul(page, "satchel")).toMatchObject({ coins: 340, items: 12 });
            // When the player opens the biome picker at the gate
            await haul(page, "openBiomePicker");
            await expect(page.getByRole("heading", { name: "Forest" })).toBeVisible();
            // Then nothing on it mentions the haul
            await expect(page.getByText(/haul|340 coins|12 items/i)).toHaveCount(0);
        }
    );

    test(
        "#1164 the death screen says nothing about the haul",
        { tag: "@1164" },
        async ({ page }) => {
            // Given the player gained 100 coins and 2 items on a trip
            await goTo(page, "forest");
            await haul(page, "pickUp", { coins: 100, parts: 2 });
            // When they die
            await haul(page, "killPlayer");
            // Then the game-over screen shows only its title and the restart button
            await expect.poll(() => haul(page, "gameOverTexts")).toEqual(["GAME OVER", "RESTART"]);
        }
    );
});

test.describe("Saves", () => {
    test(
        "#1164 a waiting satchel survives saving and loading",
        { tag: "@1164" },
        async ({ page }) => {
            // Given a satchel of 100 coins waits in the Forest and the game is saved in town
            await goTo(page, "forest");
            await haul(page, "pickUp", { coins: 100 });
            await dieAndRestart(page);
            await page.keyboard.press("s");
            // When the game is reloaded from that save
            await page.reload();
            await page.getByRole("button", { name: "Start" }).click();
            await page.getByRole("button", { name: "Load" }).first().click();
            await arriveIn(page, "town");
            // Then the satchel still waits
            expect(await haul(page, "satchel")).toMatchObject({ biome: "forest", coins: 100 });
        }
    );
});

test.describe("Saving", () => {
    test("#1164 the game saves only in town", { tag: "@1164" }, async ({ page }) => {
        // Given the game was saved in town
        await page.keyboard.press("s");
        // And the player picked up 100 coins on a trip
        const before = await haul(page, "belongings");
        await goTo(page, "forest");
        await haul(page, "pickUp", { coins: 100 });
        // When they try to save in the Forest, then reload
        await page.keyboard.press("s");
        await page.reload();
        await page.getByRole("button", { name: "Start" }).click();
        await page.getByRole("button", { name: "Load" }).first().click();
        await arriveIn(page, "town");
        // Then the save is the one from town, without the trip's coins
        expect((await haul(page, "belongings")).coins).toBe(before.coins);
    });
});

test.describe("Progression tools", () => {
    test(
        "#1164 the Progression group can drop and clear a test haul",
        { tag: "@1164" },
        async ({ page }) => {
            // Given a playtest in the Forest
            await haul(page, "startPlaytest");
            await goTo(page, "forest");
            // When a 200-coin, 5-item test haul is dropped at the player
            await haul(page, "dropTestHaul", { coins: 200, items: 5 });
            // Then a satchel with it waits at the player's feet
            const here = await haul(page, "player");
            const satchel = (await haul(page, "satchel"))!;
            expect(satchel).toMatchObject({ biome: "forest", coins: 200, items: 5 });
            expect(Math.hypot(satchel.x - here.x, satchel.y - here.y)).toBeLessThan(40);
            // And clearing it removes it
            await haul(page, "clearHaul");
            expect(await haul(page, "satchel")).toBeNull();
        }
    );

    test("#1164 the Progression group shows the haul tools", { tag: "@1164" }, async ({ page }) => {
        // Given God mode is on at the main menu
        await page.reload();
        // When the player opens Settings
        const group = await openProgression(page);
        // Then the Progression group offers to drop and clear a test haul
        await expect(group.getByRole("button", { name: "Drop test haul" })).toBeVisible();
        await expect(group.getByRole("button", { name: "Clear haul" })).toBeVisible();
    });
});
