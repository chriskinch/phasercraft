import { test } from "@playwright/test";
import {
    buildings,
    centreX,
    enterTown,
    expect,
    labelOf,
    labels,
    onScreen,
    overlaps,
    standAt,
} from "./support/town";

// Town building labels (#1161, goals epic #1150). Every building the player can
// use shows its name above its door at all times, not only when stood on.
// Font, colour and exact height are reviewed by eye, not here.

// The buildings the player can use today. The quest board (#1165) joins this
// list in its own spec PR.
const NAMES = [
    "Alchemist",
    "Altar of Ascension",
    "Arcanum",
    "Armory",
    "Blacksmith",
    "Gate",
    "Merchant",
];

test.describe("Town building labels", () => {
    test(
        "#1161 every building the player can use is labelled with its name",
        { tag: "@1161" },
        async ({ page }) => {
            // Given a new player in town
            await enterTown(page);
            // When they look around
            const shown = (await labels(page)).map((l) => l.name).sort();
            // Then each usable building has exactly one label with its name
            expect(shown).toEqual(NAMES);
            expect((await buildings(page)).map((b) => b.name).sort()).toEqual(NAMES);
        }
    );

    test("#1161 each label sits above its own door", { tag: "@1161" }, async ({ page }) => {
        // Given a new player in town
        await enterTown(page);
        // When they look at each building
        for (const building of await buildings(page)) {
            const label = await labelOf(page, building.name);
            // Then its label is centred over the door and wholly above it
            expect(Math.abs(centreX(label.box) - building.door.x)).toBeLessThanOrEqual(24);
            expect(label.box.bottom).toBeLessThan(building.door.y);
            // And close enough to read as that building's (within 240px above)
            expect(building.door.y - label.box.bottom).toBeLessThanOrEqual(240);
        }
    });

    test(
        "#1161 labels show without standing on the building",
        { tag: "@1161" },
        async ({ page }) => {
            // Given a new player in town
            await enterTown(page);
            const all = await buildings(page);
            const gate = all.find((b) => b.name === "Gate")!;
            // When they stand at the gate, away from every other building
            await standAt(page, gate.door);
            // Then every label is still shown
            for (const label of await labels(page)) {
                expect(label.visible, `${label.name} label`).toBe(true);
            }
            // And standing at any one building hides none of the others
            for (const building of all) {
                await standAt(page, building.door);
                const hidden = (await labels(page)).filter((l) => !l.visible).map((l) => l.name);
                expect(hidden, `standing at ${building.name}`).toEqual([]);
            }
        }
    );

    test(
        "#1161 a building's label is on screen when the player is at its door",
        { tag: "@1161" },
        async ({ page }) => {
            // Given a new player in town
            await enterTown(page);
            const view = page.viewportSize()!;
            for (const building of await buildings(page)) {
                // When they walk up to the building
                await standAt(page, building.door);
                // Then its whole label is inside the screen
                const box = await onScreen(page, (await labelOf(page, building.name)).box);
                expect(box.left, building.name).toBeGreaterThanOrEqual(0);
                expect(box.top, building.name).toBeGreaterThanOrEqual(0);
                expect(box.right, building.name).toBeLessThanOrEqual(view.width);
                expect(box.bottom, building.name).toBeLessThanOrEqual(view.height);
            }
        }
    );

    test(
        "#1161 the Enter and Travel buttons never cover a label",
        { tag: "@1161" },
        async ({ page }) => {
            // Given a new player in town
            await enterTown(page);
            const action = page.getByTestId("poi-action").getByRole("button");
            for (const building of await buildings(page)) {
                // When they stand at a building that offers a button
                await standAt(page, building.door);
                if (!(await action.isVisible())) continue; // the locked altar offers none
                // Then the button and the building's label do not overlap
                const button = (await action.boundingBox())!;
                const label = await onScreen(page, (await labelOf(page, building.name)).box);
                const buttonBox = {
                    left: button.x,
                    top: button.y,
                    right: button.x + button.width,
                    bottom: button.y + button.height,
                };
                expect(overlaps(buttonBox, label), building.name).toBe(false);
            }
        }
    );

    test("#1161 no two labels overlap", { tag: "@1161" }, async ({ page }) => {
        // Given a new player in town
        await enterTown(page);
        // When they look at all the labels
        const all = await labels(page);
        // Then each one can be read on its own
        for (const [i, a] of all.entries()) {
            for (const b of all.slice(i + 1)) {
                expect(overlaps(a.box, b.box), `${a.name} / ${b.name}`).toBe(false);
            }
        }
    });

    test(
        "#1161 the altar keeps saying what it needs under its name",
        { tag: "@1161" },
        async ({ page }) => {
            // Given a level 1 player in town
            await enterTown(page);
            // When they look at the altar
            const altar = await labelOf(page, "Altar of Ascension");
            // Then its label shows the name with the level it needs underneath
            expect(altar.note).toBe("Reach level 50");
            expect(altar.visible).toBe(true);
        }
    );
});
