import { test } from "@playwright/test";
import {
    boardAndGate,
    carrying,
    closePanel,
    expect,
    forestKills,
    loadOldSave,
    MILESTONES,
    newCharacterInTown,
    openProgressionInGame,
    quests,
    QUEST_LAB,
    reloadAndLoad,
    sellFirstItemToMerchant,
    setQuest,
    setQuests,
    shownMilestones,
    visitBoard,
} from "./support/quests";

// Clear player goals (epic #1150): the town quest board (#1165). A fixed
// ladder of 14 milestones, three on show at a time, each paying once on the
// next visit to the board. Rewards are placeholders until playtest tuning, so
// only the coin rewards of milestones 1 and 3 and the sealed scroll of
// milestone 4 are checked by amount.

const ladder = (from: number, to: number) => MILESTONES.slice(from - 1, to);

test.describe("Quest board", () => {
    test(
        "#1165 a new character sees the first three milestones",
        { tag: "@1165" },
        async ({ page }) => {
            // Given a new character in town
            await newCharacterInTown(page);
            // When they open the quest board
            const board = await visitBoard(page);
            // Then it lists milestones 1 to 3 with their rewards, none done
            expect(await shownMilestones(board)).toEqual(ladder(1, 3));
            await expect(board.getByText("50 coins")).toBeVisible();
            expect(Object.values(await quests(page)).every((s) => s === "open")).toBe(true);
        }
    );

    test("#1165 the board stands beside the town gate", { tag: "@1165" }, async ({ page }) => {
        // Given a new character in town
        await newCharacterInTown(page);
        // When they look for the board
        const { board, gate } = await boardAndGate(page);
        // Then it is within 160px of the gate
        expect(Math.hypot(board.x - gate.x, board.y - gate.y)).toBeLessThanOrEqual(160);
    });

    test("#1165 a counted milestone shows its progress", { tag: "@1165" }, async ({ page }) => {
        // Given a character who has killed 4 Forest enemies
        await loadOldSave(page, forestKills(4));
        // When they open the board
        const board = await visitBoard(page);
        // Then the first milestone reads 4/10
        await expect(board.getByRole("listitem").first()).toContainText("4/10");
    });

    test("#1165 a met milestone pays on the next visit", { tag: "@1165" }, async ({ page }) => {
        // Given a character whose first milestone is done but not paid
        await newCharacterInTown(page);
        await setQuest(page, 1, "done");
        const before = await carrying(page);
        // When they open the board
        const board = await visitBoard(page);
        // Then they get its 50 coins, it leaves the board, and milestone 4 comes up
        expect((await carrying(page)).coins).toBe(before.coins + 50);
        expect((await quests(page))[1]).toBe("paid");
        expect(await shownMilestones(board)).toEqual(ladder(2, 4));
    });

    test("#1165 a milestone pays only once", { tag: "@1165" }, async ({ page }) => {
        // Given a milestone was paid on the last visit
        await newCharacterInTown(page);
        await setQuest(page, 1, "done");
        await visitBoard(page);
        await closePanel(page);
        const before = await carrying(page);
        // When they open the board again
        await visitBoard(page);
        // Then nothing more is paid
        expect((await carrying(page)).coins).toBe(before.coins);
    });

    test(
        "#1165 a milestone done early waits until it comes up",
        { tag: "@1165" },
        async ({ page }) => {
            // Given milestone 4 is done while 1 to 3 are not
            await newCharacterInTown(page);
            await setQuest(page, 4, "done");
            const before = await carrying(page);
            // When they open the board
            const board = await visitBoard(page);
            // Then milestone 4 is not shown and not paid
            expect(await shownMilestones(board)).toEqual(ladder(1, 3));
            expect((await quests(page))[4]).toBe("done");
            expect((await carrying(page)).sealedScrolls).toBe(before.sealedScrolls);
        }
    );

    test(
        "#1165 a milestone done early pays as soon as it comes up",
        { tag: "@1165" },
        async ({ page }) => {
            // Given milestones 1 and 4 are done, and 2 and 3 are not
            await newCharacterInTown(page);
            await setQuests(page, [1, 4], "done");
            const before = await carrying(page);
            // When they open the board
            const board = await visitBoard(page);
            // Then 1 pays, 4 comes up and pays in the same visit, and 5 comes up
            const after = await carrying(page);
            expect(after.coins).toBe(before.coins + 50);
            expect(after.sealedScrolls).toBe(before.sealedScrolls + 1);
            expect(await quests(page)).toMatchObject({ 1: "paid", 4: "paid" });
            expect(await shownMilestones(board)).toEqual([
                MILESTONES[1],
                MILESTONES[2],
                MILESTONES[4],
            ]);
        }
    );

    test("#1165 an item reward goes into the bags", { tag: "@1165" }, async ({ page }) => {
        // Given milestones 1 and 2 are done
        await newCharacterInTown(page);
        await setQuests(page, [1, 2], "done");
        const before = await carrying(page);
        // When they open the board
        await visitBoard(page);
        // Then a common chest piece is added to the bags
        const added = (await carrying(page)).inventory.length - before.inventory.length;
        expect(added).toBe(1);
        expect((await carrying(page)).inventory).toContainEqual({ slot: "body", rarity: "common" });
    });

    test(
        "#1165 selling to the Merchant completes milestone 3",
        { tag: "@1165" },
        async ({ page }) => {
            // Given a character carrying an item (milestone 2's chest piece)
            await newCharacterInTown(page);
            await setQuests(page, [1, 2], "done");
            await visitBoard(page);
            await closePanel(page);
            const before = await carrying(page);
            // When they sell it to the Merchant
            await sellFirstItemToMerchant(page);
            // Then milestone 3 is done, and pays its 100 coins on the next visit
            expect((await quests(page))[3]).toBe("done");
            const sold = (await carrying(page)).coins;
            expect(sold).toBeGreaterThan(before.coins);
            await visitBoard(page);
            expect((await carrying(page)).coins).toBe(sold + 100);
        }
    );

    test("#1165 paid milestones stay paid after a reload", { tag: "@1165" }, async ({ page }) => {
        // Given milestone 1 was paid and the game saved
        await newCharacterInTown(page);
        await setQuest(page, 1, "done");
        await visitBoard(page);
        await closePanel(page);
        // When the page is reloaded and the save loaded again
        await reloadAndLoad(page);
        // Then milestone 1 is still paid and the board starts at milestone 2
        expect((await quests(page))[1]).toBe("paid");
        expect(await shownMilestones(await visitBoard(page))).toEqual(ladder(2, 4));
    });

    test("#1165 finishing the ladder says so", { tag: "@1165" }, async ({ page }) => {
        // Given every milestone is paid
        await newCharacterInTown(page);
        await setQuests(
            page,
            [...MILESTONES.keys()].map((i) => i + 1),
            "paid"
        );
        // When they open the board
        const board = await visitBoard(page);
        // Then it shows no milestones and says the ladder is complete
        await expect(board.getByRole("listitem")).toHaveCount(0);
        await expect(board.getByText(/all milestones complete/i)).toBeVisible();
    });
});

test.describe("Quest board with an old save", () => {
    test(
        "#1165 an old save starts with the milestones it already meets marked done",
        { tag: "@1165" },
        async ({ page }) => {
            // Given a save from before the board: 12 Forest kills, a miniboss
            // killed, a passive attuned and a spell merged to level 3
            await loadOldSave(page, {
                bestiary: {
                    boar: { kills: 12, seenDrops: [] },
                    "miniboss:boar": { kills: 1, seenDrops: [] },
                },
                learnedPassives: ["Brawn"],
                learnedSpells: { Whirlwind: 3 },
            });
            // Then the milestones it shows (1, 8, 9, 13) are done, and so are the
            // ones a save can't show (3-7, 11) that come before one it meets
            const state = await quests(page);
            for (const m of [1, 3, 4, 5, 6, 7, 8, 9, 11, 13]) expect(state[m]).toBe("done");
            // And no equipped item and no boss kills leave 2, 10, 12 and 14 open
            for (const m of [2, 10, 12, 14]) expect(state[m]).toBe("open");
            // And the first visit pays every done milestone as it comes up
            // (50 + 100 + 300 coins from 1, 3 and 9), stopping at 2, 10 and 12
            const before = await carrying(page);
            const board = await visitBoard(page);
            expect((await carrying(page)).coins).toBe(before.coins + 450);
            expect(await shownMilestones(board)).toEqual([
                MILESTONES[1],
                MILESTONES[9],
                MILESTONES[11],
            ]);
        }
    );

    test(
        "#1165 an old save that meets nothing starts at milestone 1",
        { tag: "@1165" },
        async ({ page }) => {
            // Given a save from before the board with no kills or progress
            await loadOldSave(page, {});
            // When they open the board
            const board = await visitBoard(page);
            // Then it shows milestones 1 to 3 and pays nothing
            expect(await shownMilestones(board)).toEqual(ladder(1, 3));
            expect(Object.values(await quests(page)).every((s) => s === "open")).toBe(true);
        }
    );
});

test.describe("Progression group: milestones", () => {
    test("#1165 each milestone can be set from Settings", { tag: "@1165" }, async ({ page }) => {
        // Given God mode on, in town
        await newCharacterInTown(page);
        // When milestone 5 is set to Done in the Progression group
        const group = await openProgressionInGame(page);
        const row = group.getByRole("combobox", { name: "Milestone 5", exact: true });
        await expect(row).toHaveValue("open");
        await row.selectOption("done");
        // Then the game holds milestone 5 as done
        expect((await quests(page))[5]).toBe("done");
        // And every milestone has a row offering not done, done and paid
        for (let m = 1; m <= MILESTONES.length; m++) {
            const options = group
                .getByRole("combobox", { name: `Milestone ${m}`, exact: true })
                .locator("option");
            await expect(options).toHaveText(["Not done", "Done", "Paid"]);
        }
    });

    test(
        "#1165 without God mode there are no milestone controls",
        { tag: "@1165" },
        async ({ page }) => {
            // Given God mode off
            await page.addInitScript(() => {
                window.localStorage.setItem("settings", JSON.stringify({ godMode: false }));
            });
            await page.goto("/");
            // When they open Settings
            await page.getByRole("button", { name: "Settings" }).click();
            // Then there are no milestone rows, and no quest controls in the game
            await expect(page.getByRole("combobox", { name: /Milestone \d+/ })).toHaveCount(0);
            expect(await page.evaluate((k) => k in window, QUEST_LAB)).toBe(false);
        }
    );
});
