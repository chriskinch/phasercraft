import { test } from "@playwright/test";
import {
    BIOMES,
    closePicker,
    expectLocked,
    expectOpen,
    fineControl,
    openBiomePicker,
    openGame,
    openProgression,
    pickerEntry,
    startNewCharacter,
    startPlaytest,
} from "./support/biomes";
import {
    BOSSES,
    backToTown,
    bossLab,
    expect,
    goToBoss,
    goToBossButton,
    newTrip,
    waitForBoss,
} from "./support/bosses";

// Clear player goals (epic #1150): the biome boss system (#1156). One boss per
// biome waits in an arena at the biome's far edge, at the level its band ends.
// Its first kill opens the next biome; every kill pays a big drop. How each
// boss fights (moves, adds, phase transitions) is the combat epic's (#1177)
// and each boss's own issue (#1157-#1159); these specs cover only its place in
// progression. One scenario per test, tagged with its issue.

test.describe("Where bosses wait", () => {
    for (const biome of BIOMES) {
        test(
            `#1156 the ${biome} boss, the ${BOSSES[biome].name}, waits in its arena at level ${BOSSES[biome].level}`,
            { tag: "@1156" },
            async ({ page }) => {
                // Given a new character in town, in a playtest
                await openGame(page);
                await startNewCharacter(page);
                // When they use Progression's "Go to <biome> boss"
                await goToBoss(page, biome);
                // Then they stand in that biome's arena, with its boss alive at
                // full health, at the level its band ends, in phase 1
                const boss = await waitForBoss(page);
                expect(boss).toEqual({
                    name: BOSSES[biome].name,
                    level: BOSSES[biome].level,
                    health: 1,
                    phase: 1,
                });
            }
        );
    }

    test("#1156 each arena sits at its biome's far edge", { tag: "@1156" }, async ({ page }) => {
        // Given a new character in town, in a playtest
        await openGame(page);
        await startNewCharacter(page);
        for (const biome of BIOMES) {
            // When they go to each biome's boss
            await goToBoss(page, biome);
            // Then its arena is at least 85% of the way to the farthest point
            // a player can walk to in that biome
            expect(await bossLab(page).arenaDepth()).toBeGreaterThanOrEqual(0.85);
            await backToTown(page);
        }
    });

    test(
        "#1156 the minimap and biome picker show an arena once it has been found",
        { tag: "@1156" },
        async ({ page }) => {
            // Given a new character whose biome picker says nothing of the Thornmane
            await openGame(page);
            await startNewCharacter(page);
            const before = await openBiomePicker(page);
            await expect(pickerEntry(before, "Forest").getByText(/Thornmane/)).toHaveCount(0);
            await closePicker(page);
            // When they reach the Forest arena
            await goToBoss(page, "Forest");
            // Then the minimap shows it, and back in town the picker's Forest
            // entry names the Thornmane
            expect(await bossLab(page).minimapShowsArena()).toBe(true);
            await backToTown(page);
            const after = await openBiomePicker(page);
            await expect(pickerEntry(after, "Forest").getByText(/Thornmane/)).toBeVisible();
        }
    );

    test(
        "#1156 locked biomes name the boss that opens them",
        { tag: "@1156" },
        async ({ page }) => {
            // Given a brand-new character in town
            await openGame(page);
            await startNewCharacter(page);
            // When they walk into the town gate
            const picker = await openBiomePicker(page);
            // Then the Desert asks for the Thornmane and the Tundra for the Dune Wyrm
            await expectLocked(picker, "Desert", "Forest");
            await expect(
                pickerEntry(picker, "Desert").getByText("Defeat the Thornmane in the Forest")
            ).toBeVisible();
            await expect(
                pickerEntry(picker, "Tundra").getByText("Defeat the Dune Wyrm in the Desert")
            ).toBeVisible();
        }
    );
});

test.describe("The fight", () => {
    test(
        "#1156 the arena seals when the fight starts and opens when the boss dies",
        { tag: "@1156" },
        async ({ page }) => {
            // Given a player in the Forest arena with the Thornmane awake
            await openGame(page);
            await startNewCharacter(page);
            await goToBoss(page, "Forest");
            await waitForBoss(page);
            await expect.poll(() => bossLab(page).arenaSealed()).toBe(true);
            // When they try to walk out for 3 seconds
            await bossLab(page).walkToArenaExit(3);
            // Then they are still inside; and once the boss dies the way out opens
            expect(await bossLab(page).inArena()).toBe(true);
            await bossLab(page).killBoss();
            await expect.poll(() => bossLab(page).arenaSealed()).toBe(false);
            await bossLab(page).walkToArenaExit(6);
            await expect.poll(() => bossLab(page).inArena()).toBe(false);
        }
    );

    test("#1156 a boss fights in three phases by health", { tag: "@1156" }, async ({ page }) => {
        // Given a player facing the Thornmane
        await openGame(page);
        await startNewCharacter(page);
        await goToBoss(page, "Forest");
        await waitForBoss(page);
        // When its health is brought to 80%, 50% and then 20%
        // Then it is in phase 1, 2 and then 3
        for (const [health, phase] of [
            [0.8, 1],
            [0.5, 2],
            [0.2, 3],
        ] as const) {
            await bossLab(page).setBossHealth(health);
            await expect.poll(async () => (await bossLab(page).boss())?.phase).toBe(phase);
        }
    });
});

test.describe("Killing a boss", () => {
    test(
        "#1156 the first Thornmane kill opens the Desert, with a banner",
        { tag: "@1156" },
        async ({ page }) => {
            // Given a new character facing the Thornmane, with the Desert locked
            await openGame(page);
            await startNewCharacter(page);
            await goToBoss(page, "Forest");
            await waitForBoss(page);
            // When they kill it
            await bossLab(page).killBoss();
            // Then the banner says the way to the Desert is open, the
            // Progression tools show the kill, and the town picker opens the
            // Desert while the Tundra stays locked
            await expect
                .poll(() => bossLab(page).banners())
                .toContain("The way to the Desert is open");
            await backToTown(page);
            const group = await openProgression(page);
            await expect(fineControl(group, "Forest boss killed")).toBeChecked();
            await expect(fineControl(group, "Desert unlocked")).toBeChecked();
            await page.getByRole("button", { name: "X", exact: true }).first().click();
            const picker = await openBiomePicker(page);
            await expectOpen(picker, "Desert");
            await expectLocked(picker, "Tundra", "Desert");
        }
    );

    test(
        "#1156 the first Dune Wyrm kill opens the Tundra, with a banner",
        { tag: "@1156" },
        async ({ page }) => {
            // Given a character facing the Dune Wyrm
            await openGame(page);
            await startNewCharacter(page);
            await goToBoss(page, "Desert");
            await waitForBoss(page);
            // When they kill it
            await bossLab(page).killBoss();
            // Then the banner says the way to the Tundra is open
            await expect
                .poll(() => bossLab(page).banners())
                .toContain("The way to the Tundra is open");
        }
    );

    test(
        "#1156 a later kill opens nothing new and shows no unlock banner",
        { tag: "@1156" },
        async ({ page }) => {
            // Given a character who has already killed the Thornmane once
            await openGame(page);
            await startNewCharacter(page);
            await goToBoss(page, "Forest");
            await waitForBoss(page);
            await bossLab(page).killBoss();
            // When they come back on a new trip and kill it again
            await newTrip(page, "Forest");
            await goToBoss(page, "Forest");
            await waitForBoss(page);
            await bossLab(page).killBoss();
            // Then this trip shows no unlock banner
            await page.waitForTimeout(1000);
            expect(await bossLab(page).banners()).not.toContain("The way to the Desert is open");
        }
    );

    for (const biome of BIOMES) {
        test(
            `#1156 every ${BOSSES[biome].name} kill drops a scroll, a passive, a schematic and a big haul`,
            { tag: "@1156" },
            async ({ page }) => {
                // Given a character facing the boss
                await openGame(page);
                await startNewCharacter(page);
                await goToBoss(page, biome);
                await waitForBoss(page);
                // When they kill it
                await bossLab(page).killBoss();
                // Then the drop always holds at least one scroll, one passive and
                // one schematic, and at least 10 drops in all (the miniboss
                // table rolled 3 times on top)
                const drops = await bossLab(page).lastBossDrops();
                expect(drops).toContain("scroll");
                expect(drops).toContain("passive");
                expect(drops).toContain("schematic");
                expect(drops.length).toBeGreaterThanOrEqual(10);
            }
        );
    }

    test(
        "#1156 a dead boss stays dead for the rest of the trip and is back next trip",
        { tag: "@1156" },
        async ({ page }) => {
            // Given a character who just killed the Thornmane
            await openGame(page);
            await startNewCharacter(page);
            await goToBoss(page, "Forest");
            await waitForBoss(page);
            await bossLab(page).killBoss();
            // When they wait in the arena for 10 seconds
            await page.waitForTimeout(10_000);
            // Then no boss has come back
            expect(await bossLab(page).boss()).toBeNull();
            // And when they go home and come back to the arena on a new trip,
            // the Thornmane waits there again at full health
            await newTrip(page, "Forest");
            await goToBoss(page, "Forest");
            const boss = await waitForBoss(page);
            expect(boss.name).toBe("Thornmane");
            expect(boss.health).toBe(1);
        }
    );

    test(
        "#1156 a killed boss joins the bestiary under its name",
        { tag: "@1156" },
        async ({ page }) => {
            // Given a character who killed the Thornmane
            await openGame(page);
            await startNewCharacter(page);
            await goToBoss(page, "Forest");
            await waitForBoss(page);
            await bossLab(page).killBoss();
            // When they open the Bestiary
            await bossLab(page).openCharacterMenu();
            await page.getByRole("button", { name: "Bestiary", exact: true }).click();
            // Then the Forest list has the Thornmane
            await expect(
                page
                    .getByRole("list", { name: "Forest" })
                    .getByRole("button", { name: "Thornmane" })
            ).toBeVisible();
        }
    );
});

test.describe("Progression tools", () => {
    test(
        "#1156 a playtest offers Go to boss for every biome",
        { tag: "@1156" },
        async ({ page }) => {
            // Given a new character in town with God mode on
            await openGame(page);
            await startNewCharacter(page);
            // When they start a playtest in Settings
            const group = await openProgression(page);
            await startPlaytest(group);
            // Then Progression has a "Go to <biome> boss" button for each
            // biome, even ones still locked
            for (const biome of BIOMES) {
                await expect(goToBossButton(group, biome)).toBeVisible();
            }
        }
    );
});
