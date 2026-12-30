import { test } from "@playwright/test";
import {
    expect,
    expectNoHint,
    hasDropTool,
    hintNaming,
    newCharacterInTheField,
    newCharacterWithoutGodMode,
    oldSaveInTheField,
    pickUp,
    waitForHintsToClear,
    type DropKind,
} from "./support/hints";

// First-time hints (#1163, goals epic #1150). The first time a character picks
// up something a town building (or the bag) handles, a one-line hint names
// where to take it. Each hint shows once per character. Tests check where a
// hint points, not its exact words; the copy is in the PR body and is reviewed
// by eye.

const FIRSTS: { kind: DropKind; what: string; place: RegExp; where: string }[] = [
    { kind: "sealed-scroll", what: "sealed scroll", place: /Arcanum/, where: "the Arcanum" },
    { kind: "schematic", what: "schematic", place: /Blacksmith/, where: "the Blacksmith" },
    { kind: "special", what: "special item", place: /Blacksmith/, where: "the Blacksmith" },
    { kind: "monster-part", what: "monster part", place: /Blacksmith/, where: "the Blacksmith" },
    {
        kind: "epic-passive-scroll",
        what: "epic passive scroll",
        place: /Arcanum/,
        where: "the Arcanum",
    },
    { kind: "passive-scroll", what: "passive scroll", place: /bag/i, where: "the bag" },
    { kind: "spell-scroll", what: "spell scroll", place: /bag/i, where: "the bag" },
];

test.describe("First-time hints", () => {
    for (const { kind, what, place, where } of FIRSTS) {
        test(`#1163 a first ${what} points to ${where}`, { tag: "@1163" }, async ({ page }) => {
            // Given a brand-new character out in the forest
            await newCharacterInTheField(page);
            // When they pick up their first one
            await pickUp(page, kind);
            // Then a one-line hint names where to take it
            await expect(hintNaming(page, place)).toBeVisible();
        });
    }

    test("#1163 each hint shows only once", { tag: "@1163" }, async ({ page }) => {
        // Given a character who has had the sealed scroll hint
        await newCharacterInTheField(page);
        await pickUp(page, "sealed-scroll");
        await expect(hintNaming(page, /Arcanum/)).toBeVisible();
        await waitForHintsToClear(page);
        // When they pick up a second sealed scroll
        await pickUp(page, "sealed-scroll");
        // Then no hint shows
        await expectNoHint(page);
    });

    test("#1163 two firsts in a row both get their hint", { tag: "@1163" }, async ({ page }) => {
        // Given a brand-new character out in the forest
        await newCharacterInTheField(page);
        // When they pick up a first sealed scroll and, straight after, a first schematic
        await pickUp(page, "sealed-scroll");
        await pickUp(page, "schematic");
        // Then the Arcanum hint shows first, on its own
        await expect(hintNaming(page, /Arcanum/)).toBeVisible();
        await expect(hintNaming(page, /Blacksmith/)).toHaveCount(0);
        // And the Blacksmith hint shows after it, once the Arcanum hint has gone
        await expect(hintNaming(page, /Blacksmith/)).toBeVisible();
        await expect(hintNaming(page, /Arcanum/)).toHaveCount(0);
    });

    test(
        "#1163 an old save gets no hint for what it already has",
        { tag: "@1163" },
        async ({ page }) => {
            // Given a save from before hints, already holding a sealed scroll
            await oldSaveInTheField(page, { sealedScrolls: 1 });
            // When the player picks up another sealed scroll
            await pickUp(page, "sealed-scroll");
            // Then no hint shows
            await expectNoHint(page);
        }
    );

    test(
        "#1163 an old save still gets hints for what is new to it",
        { tag: "@1163" },
        async ({ page }) => {
            // Given a save from before hints, holding a sealed scroll but never a schematic
            await oldSaveInTheField(page, { sealedScrolls: 1 });
            // When the player picks up their first schematic
            await pickUp(page, "schematic");
            // Then the Blacksmith hint shows
            await expect(hintNaming(page, /Blacksmith/)).toBeVisible();
        }
    );

    test(
        "#1163 the drop tool is not in the game without God mode",
        { tag: "@1163" },
        async ({ page }) => {
            // Given God mode is off
            // When a new character starts
            await newCharacterWithoutGodMode(page);
            // Then the test-only drop tool does not exist
            expect(await hasDropTool(page)).toBe(false);
        }
    );
});
