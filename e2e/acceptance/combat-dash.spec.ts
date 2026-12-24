import { test } from "@playwright/test";
import {
    dashToward,
    dashTuning,
    distance,
    enterCombatLab,
    expect,
    openCombatLab,
    openGame,
    player,
    settle,
    startFight,
    toward,
} from "./support/combat";

// Smarter enemy combat (epic #1167): the dash (#1168) and the first Combat lab
// tools (#1169). One scenario per test, tagged with its issue. Dash numbers are
// provisional until Chris's playtest, so specs read them from the game's tuning
// rather than hard-coding them.

test.describe("Dash", () => {
    test(
        "#1168 a dash carries the player its distance toward the pointer",
        { tag: "@1168" },
        async ({ page }) => {
            // Given the player standing in open ground
            await enterCombatLab(page);
            const { distance: reach, duration } = await dashTuning(page);
            const start = await page.evaluate(() => window.__combatLab!.placeInOpen(400));
            // When they dash toward a point 300px away
            const target = { x: start.x + 300, y: start.y };
            await dashToward(page, target);
            await settle(page, duration);
            // Then they move the dash distance toward it and stop
            const end = await player(page);
            expect(distance(start, end)).toBeGreaterThan(reach * 0.9);
            expect(distance(start, end)).toBeLessThan(reach * 1.1);
            expect(distance(end, toward(start, target, reach))).toBeLessThan(reach * 0.15);
        }
    );

    test("#1168 a wall stops a dash", { tag: "@1168" }, async ({ page }) => {
        // Given a wall 50px ahead of the player
        await enterCombatLab(page);
        const { duration } = await dashTuning(page);
        const { player: start, beyond } = await page.evaluate(() =>
            window.__combatLab!.placeFacingWall(50)
        );
        // When they dash into it
        await dashToward(page, beyond);
        await settle(page, duration);
        // Then they stop at the wall
        expect(distance(start, await player(page))).toBeLessThan(60);
    });

    test("#1168 the dash waits for its cooldown", { tag: "@1168" }, async ({ page }) => {
        // Given a dash was just used
        await enterCombatLab(page);
        const { distance: reach, duration, cooldown } = await dashTuning(page);
        const start = await page.evaluate(() => window.__combatLab!.placeInOpen(3 * 140 + 200));
        const far = { x: start.x + 1000, y: start.y };
        await dashToward(page, far);
        await settle(page, duration);
        const afterFirst = await player(page);
        // When they dash again before the cooldown ends
        await dashToward(page, far);
        await settle(page, duration);
        // Then nothing happens
        expect(distance(afterFirst, await player(page))).toBeLessThan(reach * 0.5);
        // And after the cooldown it works again
        await settle(page, cooldown);
        const ready = await player(page);
        await dashToward(page, far);
        await settle(page, duration);
        expect(distance(ready, await player(page))).toBeGreaterThan(reach * 0.9);
    });

    for (const kind of ["cast", "channel"] as const) {
        test(`#1168 a dash cancels a ${kind} in progress`, { tag: "@1168" }, async ({ page }) => {
            // Given the player is casting or channelling
            await enterCombatLab(page);
            const { distance: reach, duration } = await dashTuning(page);
            const start = await page.evaluate(() => window.__combatLab!.placeInOpen(400));
            await page.evaluate((k) => window.__combatLab!.startSpell(k), kind);
            // When they dash
            await dashToward(page, { x: start.x + 300, y: start.y });
            await settle(page, duration);
            // Then the spell is cancelled and the dash happens
            const end = await player(page);
            expect(end.casting).toBe(false);
            expect(end.channelling).toBe(false);
            expect(distance(start, end)).toBeGreaterThan(reach * 0.9);
        });
    }

    for (const effect of ["stun", "root"] as const) {
        test(`#1168 a ${effect}ned player can't dash`, { tag: "@1168" }, async ({ page }) => {
            // Given the player is stunned or rooted
            await enterCombatLab(page);
            const { duration } = await dashTuning(page);
            const start = await page.evaluate(() => window.__combatLab!.placeInOpen(400));
            await page.evaluate((e) => window.__combatLab!.controlPlayer(e, 3), effect);
            // When they press dash
            await dashToward(page, { x: start.x + 300, y: start.y });
            await settle(page, duration);
            // Then nothing happens
            expect(distance(start, await player(page))).toBeLessThan(5);
        });
    }

    test("#1168 auto-attacks still land during a dash", { tag: "@1168" }, async ({ page }) => {
        // Given an imp shooting at the player, and a dodge window long enough
        // to cover several of its bolts
        await enterCombatLab(page);
        const start = await page.evaluate(() => window.__combatLab!.placeInOpen(400));
        await page.evaluate(() => window.__combatLab!.tuneDash({ dodgeWindow: 5 }));
        await page.evaluate(() => window.__combatLab!.spawnAttacker("imp"));
        const before = (await player(page)).health;
        // When the player dashes and is still in its dodge window
        await dashToward(page, { x: start.x + 300, y: start.y });
        await settle(page, 4);
        // Then the bolts still deal damage
        expect((await player(page)).health).toBeLessThan(before);
    });
});

test.describe("Dash on touch", () => {
    test.use({ hasTouch: true, isMobile: true, viewport: { width: 915, height: 412 } });

    test(
        "#1168 the thumb button dashes along the current move",
        { tag: "@1168" },
        async ({ page }) => {
            // Given a touch device and the player walking right
            await enterCombatLab(page);
            const { distance: reach, duration } = await dashTuning(page);
            const start = await page.evaluate(() => window.__combatLab!.placeInOpen(600));
            const ahead = await page.evaluate(
                (p) => window.__combatLab!.toScreen({ x: p.x + 400, y: p.y }),
                start
            );
            await page.touchscreen.tap(ahead.x, ahead.y);
            // When they tap the dash button at the bottom right
            const button = page.getByRole("button", { name: "Dash" });
            const box = (await button.boundingBox())!;
            const view = page.viewportSize()!;
            expect(box.x + box.width / 2).toBeGreaterThan(view.width / 2);
            expect(box.y + box.height / 2).toBeGreaterThan(view.height / 2);
            const before = await player(page);
            await button.tap();
            await settle(page, duration);
            // Then they dash along their move direction
            const end = await player(page);
            expect(end.x - before.x).toBeGreaterThan(reach * 0.9);
            expect(Math.abs(end.y - before.y)).toBeLessThan(reach * 0.2);
        }
    );
});

test.describe("Combat lab", () => {
    test("#1169 God mode shows the Combat lab tools", { tag: "@1169" }, async ({ page }) => {
        // Given God mode on
        await openGame(page, true);
        // When the player opens Settings
        const labGroup = await openCombatLab(page);
        // Then Combat lab shows dash sliders, practice dummy, freeze AI and copy values
        await expect(labGroup).toBeVisible();
        for (const name of [
            /dash distance/i,
            /dash duration/i,
            /dodge window/i,
            /dash cooldown/i,
        ]) {
            await expect(labGroup.getByRole("slider", { name })).toBeVisible();
        }
        await expect(labGroup.getByRole("button", { name: /practice dummy/i })).toBeVisible();
        await expect(labGroup.getByText(/freeze ai/i)).toBeVisible();
        await expect(labGroup.getByRole("button", { name: /copy values/i })).toBeVisible();
        await expect(labGroup.getByRole("button", { name: /reset/i })).toBeVisible();
    });

    test("#1169 without God mode there is no Combat lab", { tag: "@1169" }, async ({ page }) => {
        // Given God mode off
        await openGame(page, false);
        // When the player opens Settings
        const labGroup = await openCombatLab(page);
        // Then the Combat lab is hidden and the game exposes no lab tools
        await expect(labGroup).toHaveCount(0);
        expect(await page.evaluate(() => window.__combatLab === undefined)).toBe(true);
    });

    test(
        "#1169 a dash slider change applies to the next dash",
        { tag: "@1169" },
        async ({ page }) => {
            // Given the dash distance slider set to 200
            await openGame(page, true);
            const labGroup = await openCombatLab(page);
            await labGroup.getByRole("slider", { name: /dash distance/i }).fill("200");
            // When the player dashes in a fight
            await startFight(page);
            const { duration } = await dashTuning(page);
            const start = await page.evaluate(() => window.__combatLab!.placeInOpen(400));
            await dashToward(page, { x: start.x + 400, y: start.y });
            await settle(page, duration);
            // Then they move the new distance
            const moved = distance(start, await player(page));
            expect(moved).toBeGreaterThan(180);
            expect(moved).toBeLessThan(220);
        }
    );

    test(
        "#1169 Copy values copies only what changed",
        { tag: "@1169" },
        async ({ page, context }) => {
            await context.grantPermissions(["clipboard-read", "clipboard-write"]);
            // Given the dash cooldown changed to 2s
            await openGame(page, true);
            const labGroup = await openCombatLab(page);
            await labGroup.getByRole("slider", { name: /dash cooldown/i }).fill("2");
            // When the player presses Copy values
            await labGroup.getByRole("button", { name: /copy values/i }).click();
            // Then the clipboard holds JSON with exactly that change
            const copied = await page.evaluate(() => navigator.clipboard.readText());
            expect(JSON.parse(copied)).toEqual({ dash: { cooldown: 2 } });
            // And Reset brings the defaults back, so nothing is left to copy
            await labGroup.getByRole("button", { name: /reset/i }).click();
            await labGroup.getByRole("button", { name: /copy values/i }).click();
            expect(JSON.parse(await page.evaluate(() => navigator.clipboard.readText()))).toEqual(
                {}
            );
        }
    );

    test(
        "#1169 the practice dummy's slam can be dashed out of",
        { tag: "@1169" },
        async ({ page }) => {
            // Given a practice dummy next to the player
            await enterCombatLab(page);
            const start = await page.evaluate(() => window.__combatLab!.placeInOpen(500));
            const dummy = await page.evaluate(() => window.__combatLab!.spawnDummy(30));
            // When the player stays put through a slam
            const full = (await player(page)).health;
            const first = await page.evaluate(() => window.__combatLab!.dummyNextSlam());
            await settle(page, first + 0.2);
            // Then they take damage
            const hurt = (await player(page)).health;
            expect(hurt).toBeLessThan(full);
            // When they dash away just before the next slam lands
            await page.waitForFunction(() => window.__combatLab!.dummyNextSlam() < 0.15, null, {
                polling: 16,
                timeout: 20_000,
            });
            await dashToward(page, toward(dummy, start, 1000));
            await settle(page, 0.5);
            // Then they take none
            expect((await player(page)).health).toBe(hurt);
        }
    );

    test("#1169 Freeze AI stops enemies until switched off", { tag: "@1169" }, async ({ page }) => {
        // Given Freeze AI on and an enemy next to the player
        await openGame(page, true);
        const labGroup = await openCombatLab(page);
        await labGroup.getByRole("button", { name: /freeze ai/i }).click();
        await startFight(page);
        await page.evaluate(() => window.__combatLab!.placeInOpen(400));
        await page.evaluate(() => window.__combatLab!.spawnAttacker("ghoul"));
        const health = (await player(page)).health;
        const before = await page.evaluate(() => window.__combatLab!.enemies());
        await settle(page, 2);
        // Then it neither moves nor attacks
        expect(await page.evaluate(() => window.__combatLab!.enemies())).toEqual(before);
        expect((await player(page)).health).toBe(health);
        // When Freeze AI is switched off, Then it attacks again
        await page.evaluate(() => window.__combatLab!.freezeAI(false));
        await settle(page, 3);
        expect((await player(page)).health).toBeLessThan(health);
    });
});
