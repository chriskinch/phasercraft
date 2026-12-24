import { test } from "@playwright/test";
import {
    enterForest,
    enterTown,
    expect,
    expectAreaLevel,
    expectDanger,
    fraction,
    goToAreaLevel,
    goToFraction,
    readout,
    setLevel,
    shownLevel,
    travel,
} from "./support/areaLevel";

// Area level on the HUD (#1154, goals epic #1150): "Area Lv N" by distance,
// coloured against the player's level. Bands are the retune's (#1153): Forest
// 1-20, Desert 15-35, Tundra 30-50, rising evenly from entrance to far edge.
// Colours: grey 5+ below the player, green 4 below to level, yellow 1-3 above,
// red 4+ above.

const BANDS = {
    forest: [1, 20],
    desert: [15, 35],
    tundra: [30, 50],
} as const;

test.describe("Area level readout", () => {
    for (const biome of ["forest", "desert", "tundra"] as const) {
        const [first, last] = BANDS[biome];
        test(
            `#1154 the ${biome} reads Lv ${first} at its entrance and Lv ${last} at its far edge`,
            { tag: "@1154" },
            async ({ page }) => {
                // Given a player at the biome's entrance
                await enterForest(page);
                if (biome !== "forest") await travel(page, biome);
                // Then the HUD shows the band's first level
                await expectAreaLevel(page, first);
                // When they walk to the far edge
                await goToFraction(page, 1);
                // Then it shows the band's last level
                await expectAreaLevel(page, last);
            }
        );
    }

    test(
        "#1154 the readout follows the player as they walk",
        { tag: "@1154" },
        async ({ page }) => {
            // Given a player in the Forest
            await enterForest(page);
            const [first, last] = BANDS.forest;
            let previous = 0;
            for (const step of [0.25, 0.5, 0.75]) {
                // When they walk further out
                await goToFraction(page, step);
                // Then the HUD shows the level for where they now stand
                const here = await fraction(page);
                await expectAreaLevel(page, Math.round(first + (last - first) * here));
                // And it is higher than it was nearer the entrance
                const shown = await shownLevel(page);
                expect(shown).toBeGreaterThan(previous);
                previous = shown;
            }
            // When they walk back to the entrance
            await goToFraction(page, 0);
            // Then it drops back to the first level
            await expectAreaLevel(page, first);
        }
    );

    test("#1154 the town shows no area level", { tag: "@1154" }, async ({ page }) => {
        // Given a player in town
        await enterTown(page);
        // Then the HUD shows no area level
        await expect(readout(page)).toHaveCount(0);
    });
});

test.describe("Area level colour", () => {
    // A level 10 player in the Forest at each boundary of the colour bands.
    const cases = [
        { area: 3, danger: "grey", says: "7 below: grey" },
        { area: 5, danger: "grey", says: "5 below: grey" },
        { area: 6, danger: "green", says: "4 below: green" },
        { area: 10, danger: "green", says: "same level: green" },
        { area: 11, danger: "yellow", says: "1 above: yellow" },
        { area: 13, danger: "yellow", says: "3 above: yellow" },
        { area: 14, danger: "red", says: "4 above: red" },
        { area: 19, danger: "red", says: "9 above: red" },
    ] as const;

    for (const { area, danger, says } of cases) {
        test(
            `#1154 Area Lv ${area} for a Lv 10 player is ${says}`,
            { tag: "@1154" },
            async ({ page }) => {
                // Given a level 10 player in the Forest
                await enterForest(page);
                await setLevel(page, 10);
                // When they stand where the area level is `area`
                await goToAreaLevel(page, area);
                await expectAreaLevel(page, area);
                // Then the readout is coloured `danger`
                await expectDanger(page, danger);
            }
        );
    }

    test(
        "#1154 the colour changes when the player levels up",
        { tag: "@1154" },
        async ({ page }) => {
            // Given a level 10 player standing at Area Lv 14 (red)
            await enterForest(page);
            await setLevel(page, 10);
            await goToAreaLevel(page, 14);
            await expectDanger(page, "red");
            // When they reach level 12 without moving
            await setLevel(page, 12);
            // Then the same area reads yellow
            await expectAreaLevel(page, 14);
            await expectDanger(page, "yellow");
            // And at level 19 it reads grey
            await setLevel(page, 19);
            await expectDanger(page, "grey");
        }
    );
});
