import { test, expect, devices } from "@playwright/test";

const mobile = devices["iPhone 13 landscape"];

test.use({
    viewport: mobile.viewport,
    userAgent: mobile.userAgent,
    isMobile: true,
    deviceScaleFactor: mobile.deviceScaleFactor,
    hasTouch: true,
    serviceWorkers: "allow",
});

test.skip(({ browserName }) => browserName !== "chromium", "Offline coverage runs in Chromium.");

test("all biomes are available offline without a prior visit", async ({ page, context }) => {
    await page.goto("/");
    await page.evaluate(async () => {
        await navigator.serviceWorker.ready;
    });
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
    await expect(page.getByRole("button", { name: "New Game", exact: true })).toBeVisible();

    // Stay at the main menu until offline, so no biome has been entered.
    await context.setOffline(true);
    await page.reload();
    await expect(page.getByRole("button", { name: "New Game", exact: true })).toBeVisible();

    const maps = await page.evaluate(async () => {
        const result = [];
        for (const biome of ["forest", "desert", "tundra"]) {
            const response = await fetch(`graphics/tilesets/biomes/${biome}-map.tmj`);
            if (!response.ok) throw new Error(`${biome} map failed: ${response.status}`);
            const map = await response.json();
            result.push({ biome, width: map.width, height: map.height, type: map.type });
        }
        return result;
    });
    expect(maps).toEqual(
        ["forest", "desert", "tundra"].map((biome) => ({
            biome,
            width: 300,
            height: 300,
            type: "map",
        }))
    );

    await page.getByRole("button", { name: "New Game", exact: true }).click();
    await page.getByRole("button", { name: "Select", exact: true }).first().click();
    await page.getByRole("button", { name: "Warrior", exact: true }).click();
    await expect(page.locator("#character-select")).toBeHidden();
});
