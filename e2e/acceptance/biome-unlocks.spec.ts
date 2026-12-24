import { test } from "@playwright/test";
import {
    closeSettings,
    currentBiome,
    expect,
    expectLocked,
    expectOpen,
    fineControl,
    lab,
    loadFirstSave,
    openBiomePicker,
    openGame,
    openProgression,
    pickerEntry,
    saveFromBeforeLocks,
    saveWithProgress,
    startNewCharacter,
    startPlaytest,
} from "./support/biomes";

// Clear player goals (epic #1150): biome unlocks (#1155). Each biome after the
// Forest stays locked until the boss of the biome before it falls; saves from
// before this epic keep every biome. One scenario per test, tagged with its
// issue. Boss names are still to come (concepts first), so specs match any
// boss name in "Defeat the <boss> in the <biome>".

test.describe("Biome picker locks", () => {
    test(
        "#1155 a new character can travel only to the Forest",
        { tag: "@1155" },
        async ({ page }) => {
            // Given a brand-new character in town
            await openGame(page);
            await startNewCharacter(page);
            // When they walk into the town gate
            const picker = await openBiomePicker(page);
            // Then the Forest is open, and the Desert and Tundra are locked behind
            // the boss of the biome before each
            await expectOpen(picker, "Forest");
            await expectLocked(picker, "Desert", "Forest");
            await expectLocked(picker, "Tundra", "Desert");
        }
    );

    test("#1155 a locked biome cannot be travelled to", { tag: "@1155" }, async ({ page }) => {
        // Given a brand-new character at the biome picker
        await openGame(page);
        await startNewCharacter(page);
        const picker = await openBiomePicker(page);
        // When they try the Desert (clicking its entry, and its Travel if shown)
        const desert = pickerEntry(picker, "Desert");
        await desert.click({ force: true });
        const travel = desert.getByRole("button", { name: "Travel" });
        if ((await travel.count()) > 0) await travel.click({ force: true });
        await page.waitForTimeout(1000);
        // Then they are still in town
        expect(await currentBiome(page)).toBeNull();
        expect(await lab(page).inTown()).toBe(true);
    });

    test("#1155 the Forest is still travelled to as before", { tag: "@1155" }, async ({ page }) => {
        // Given a brand-new character at the biome picker
        await openGame(page);
        await startNewCharacter(page);
        const picker = await openBiomePicker(page);
        // When they travel to the Forest
        await pickerEntry(picker, "Forest").getByRole("button", { name: "Travel" }).click();
        // Then they arrive in the Forest
        await expect.poll(() => currentBiome(page)).toBe("forest");
    });
});

test.describe("Saves", () => {
    test(
        "#1155 a save from before biome locks keeps every biome open",
        { tag: "@1155" },
        async ({ page }) => {
            // Given a save written before biome locks existed
            await openGame(page, { slot_a: saveFromBeforeLocks("slot_a") });
            // When the player loads it and walks into the town gate
            await loadFirstSave(page);
            const picker = await openBiomePicker(page);
            // Then all three biomes are open
            for (const biome of ["Forest", "Desert", "Tundra"] as const) {
                await expectOpen(picker, biome);
            }
        }
    );

    test(
        "#1155 a save that beat the Forest boss has the Desert open and the Tundra locked",
        { tag: "@1155" },
        async ({ page }) => {
            // Given a save that opened the Desert by killing the Forest boss once
            await openGame(page, {
                slot_a: saveWithProgress("slot_a", ["forest", "desert"], { forest: 1 }),
            });
            // When the player loads it and walks into the town gate
            await loadFirstSave(page);
            const picker = await openBiomePicker(page);
            // Then the Forest and Desert are open, and the Tundra waits on the Desert boss
            await expectOpen(picker, "Forest");
            await expectOpen(picker, "Desert");
            await expectLocked(picker, "Tundra", "Desert");
        }
    );

    test(
        "#1155 a new character's locks survive saving and loading",
        { tag: "@1155" },
        async ({ page }) => {
            // Given a brand-new character who saved in town
            await openGame(page);
            await startNewCharacter(page);
            await lab(page).saveGame();
            // When the game is reopened and that save loaded
            await page.reload();
            await expect(page.getByRole("button", { name: "Start" })).toBeVisible();
            await loadFirstSave(page);
            // Then only the Forest is open, as before saving
            const picker = await openBiomePicker(page);
            await expectOpen(picker, "Forest");
            await expectLocked(picker, "Desert", "Forest");
            await expectLocked(picker, "Tundra", "Desert");
        }
    );
});

test.describe("Progression tools", () => {
    test(
        "#1155 a playtest shows a lock control per biome and a killed control per boss",
        { tag: "@1155" },
        async ({ page }) => {
            // Given a new character in town with God mode on
            await openGame(page);
            await startNewCharacter(page);
            // When they start a playtest in Settings
            const group = await openProgression(page);
            await startPlaytest(group);
            // Then the Progression group can lock or unlock the Desert and Tundra,
            // and mark each biome's boss killed; all start as the save has them
            await expect(fineControl(group, "Desert unlocked")).not.toBeChecked();
            await expect(fineControl(group, "Tundra unlocked")).not.toBeChecked();
            for (const biome of ["Forest", "Desert", "Tundra"]) {
                await expect(fineControl(group, `${biome} boss killed`)).not.toBeChecked();
            }
        }
    );

    test(
        "#1155 without a playtest there are no lock or boss controls",
        { tag: "@1155" },
        async ({ page }) => {
            // Given a new character in town with God mode on, and no playtest running
            await openGame(page);
            await startNewCharacter(page);
            // When they open Settings
            const group = await openProgression(page);
            // Then the Progression group offers no biome or boss controls, so a
            // real save can't be changed by them
            await expect(group.getByRole("checkbox", { name: /unlocked|boss killed/ })).toHaveCount(
                0
            );
        }
    );

    test(
        "#1155 unlocking the Desert in a playtest opens it in the picker",
        { tag: "@1155" },
        async ({ page }) => {
            // Given a new character in a playtest
            await openGame(page);
            await startNewCharacter(page);
            const group = await openProgression(page);
            await startPlaytest(group);
            // When they tick "Desert unlocked" and walk into the town gate
            await fineControl(group, "Desert unlocked").check();
            await closeSettings(page);
            const picker = await openBiomePicker(page);
            // Then the Desert is open and the Tundra still locked
            await expectOpen(picker, "Desert");
            await expectLocked(picker, "Tundra", "Desert");
        }
    );

    test("#1155 a boss marked killed stays marked", { tag: "@1155" }, async ({ page }) => {
        // Given a new character in a playtest
        await openGame(page);
        await startNewCharacter(page);
        let group = await openProgression(page);
        await startPlaytest(group);
        // When they tick "Forest boss killed", close Settings and open it again
        await fineControl(group, "Forest boss killed").check();
        await closeSettings(page);
        group = await openProgression(page);
        // Then the Forest boss is still marked killed, and the others are not
        await expect(fineControl(group, "Forest boss killed")).toBeChecked();
        await expect(fineControl(group, "Desert boss killed")).not.toBeChecked();
    });

    test(
        "#1155 ending the playtest puts the real locks back",
        { tag: "@1155" },
        async ({ page }) => {
            // Given a playtest in which the Desert and Tundra were unlocked
            await openGame(page);
            await startNewCharacter(page);
            const group = await openProgression(page);
            await startPlaytest(group);
            await fineControl(group, "Desert unlocked").check();
            await fineControl(group, "Tundra unlocked").check();
            // When they end the playtest and walk into the town gate
            await group.getByRole("button", { name: "End playtest" }).click();
            await closeSettings(page);
            const picker = await openBiomePicker(page);
            // Then the real character's Desert and Tundra are locked again
            await expectLocked(picker, "Desert", "Forest");
            await expectLocked(picker, "Tundra", "Desert");
        }
    );
});
