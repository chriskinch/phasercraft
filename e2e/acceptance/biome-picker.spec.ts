import { test, type Locator } from "@playwright/test";
import {
    BIOMES,
    type BiomeName,
    closeSettings,
    expect,
    expectLocked,
    expectOpen,
    fineControl,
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

// Clear player goals (epic #1150): the biome picker (#1162). Beside each
// biome's lock state (#1155), the picker marks a biome whose boss has died
// with a tick and "Boss defeated". It never shows a level or level range:
// players learn how dangerous a biome is through play (Chris, 2026-12-24).
// The waiting haul line belongs to the death haul specs (#1164) and the
// arena marker to the boss specs (#1156).

/** The boss-defeated mark in one biome's entry: a tick and "Boss defeated". */
const bossMark = (picker: Locator, biome: BiomeName): Locator =>
    pickerEntry(picker, biome).getByText(/✓\s*Boss defeated/);

async function expectDefeated(picker: Locator, defeated: readonly BiomeName[]): Promise<void> {
    for (const biome of BIOMES) {
        await expect(bossMark(picker, biome)).toHaveCount(defeated.includes(biome) ? 1 : 0);
    }
    for (const biome of defeated) await expect(bossMark(picker, biome)).toBeVisible();
}

test.describe("Boss defeated tick", () => {
    test(
        "#1162 a new character's picker marks no boss defeated",
        { tag: "@1162" },
        async ({ page }) => {
            // Given a brand-new character in town
            await openGame(page);
            await startNewCharacter(page);
            // When they walk into the town gate
            const picker = await openBiomePicker(page);
            // Then no biome says its boss is defeated
            await expectDefeated(picker, []);
        }
    );

    test(
        "#1162 a save that beat the Forest boss ticks the Forest only",
        { tag: "@1162" },
        async ({ page }) => {
            // Given a save that killed the Forest boss once, opening the Desert
            await openGame(page, {
                slot_a: saveWithProgress("slot_a", ["forest", "desert"], { forest: 1 }),
            });
            // When the player loads it and walks into the town gate
            await loadFirstSave(page);
            const picker = await openBiomePicker(page);
            // Then the Forest shows a tick and "Boss defeated"; the Desert and
            // Tundra do not, and the locks are as before
            await expectDefeated(picker, ["Forest"]);
            await expectOpen(picker, "Desert");
            await expectLocked(picker, "Tundra", "Desert");
        }
    );

    test(
        "#1162 a save that beat every boss ticks every biome",
        { tag: "@1162" },
        async ({ page }) => {
            // Given a save that killed all three biome bosses
            await openGame(page, {
                slot_a: saveWithProgress("slot_a", ["forest", "desert", "tundra"], {
                    forest: 2,
                    desert: 1,
                    tundra: 1,
                }),
            });
            // When the player loads it and walks into the town gate
            await loadFirstSave(page);
            const picker = await openBiomePicker(page);
            // Then all three biomes are open and show the tick
            for (const biome of BIOMES) await expectOpen(picker, biome);
            await expectDefeated(picker, BIOMES);
        }
    );

    test(
        "#1162 a save from before biome bosses ticks nothing",
        { tag: "@1162" },
        async ({ page }) => {
            // Given a save written before biome locks and bosses existed
            await openGame(page, { slot_a: saveFromBeforeLocks("slot_a") });
            // When the player loads it and walks into the town gate
            await loadFirstSave(page);
            const picker = await openBiomePicker(page);
            // Then every biome is open and none claims a boss kill it never had
            for (const biome of BIOMES) await expectOpen(picker, biome);
            await expectDefeated(picker, []);
        }
    );

    test(
        "#1162 marking a boss killed in a playtest ticks its biome",
        { tag: "@1162" },
        async ({ page }) => {
            // Given a new character in a playtest
            await openGame(page);
            await startNewCharacter(page);
            const group = await openProgression(page);
            await startPlaytest(group);
            // When they tick "Forest boss killed" and walk into the town gate
            await fineControl(group, "Forest boss killed").check();
            await closeSettings(page);
            const picker = await openBiomePicker(page);
            // Then the Forest shows the tick, and no other biome does
            await expectDefeated(picker, ["Forest"]);
        }
    );
});

test.describe("No area level", () => {
    test(
        "#1162 the picker shows no level or level range for any biome",
        { tag: "@1162" },
        async ({ page }) => {
            // Given a save with every biome open and every boss beaten
            await openGame(page, {
                slot_a: saveWithProgress("slot_a", ["forest", "desert", "tundra"], {
                    forest: 1,
                    desert: 1,
                    tundra: 1,
                }),
            });
            // When the player loads it and walks into the town gate
            await loadFirstSave(page);
            const picker = await openBiomePicker(page);
            // Then no biome entry mentions a level ("Lv", "Level" or a range like 1–20)
            for (const biome of BIOMES) {
                const entry = pickerEntry(picker, biome);
                await expect(entry).toBeVisible();
                await expect(entry).not.toContainText(/\bLv\b|\blevel\b|\d+\s*[–-]\s*\d+/i);
            }
        }
    );
});
