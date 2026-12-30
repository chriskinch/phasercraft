import { test } from "@playwright/test";
import {
    dashToward,
    dashTuning,
    distance,
    enterCombatLab,
    expect,
    openGame,
    settle,
} from "./support/combat";
import { clearDust, dust, heroPose, sawLean } from "./support/dashLook";

// The dash redesign (#1207, combat epic #1167): a lean frame, dust and the
// pixel-chip button, and the dash back for every player. Distances come from
// the game's tuning: the starting point is 96 game px (down from 120) in 0.10s, and Chris tunes it in
// Combat lab, so no test hard-codes it.

test.describe("Dash look", () => {
    test(
        "#1207 the hero shows the lean frame while dashing",
        { tag: "@1207" },
        async ({ page }) => {
            // Given the player standing in open ground
            await enterCombatLab(page);
            const { duration } = await dashTuning(page);
            const start = await page.evaluate(() => window.__combatLab!.placeInOpen(300));
            expect((await heroPose(page)).frame).not.toBe("dash");
            // When they dash to the right
            await dashToward(page, { x: start.x + 300, y: start.y });
            // Then the lean frame shows, facing right
            const pose = await sawLean(page, duration);
            expect(pose).not.toBeNull();
            expect(pose!.facingLeft).toBe(false);
            // And it is gone once the dash ends
            await settle(page, duration);
            expect((await heroPose(page)).frame).not.toBe("dash");
        }
    );

    test(
        "#1207 a dash to the left shows the lean frame mirrored",
        { tag: "@1207" },
        async ({ page }) => {
            // Given the player standing in open ground
            await enterCombatLab(page);
            const { duration } = await dashTuning(page);
            const start = await page.evaluate(() => window.__combatLab!.placeInOpen(300));
            // When they dash to the left
            await dashToward(page, { x: start.x - 300, y: start.y });
            // Then the lean frame shows, facing left
            const pose = await sawLean(page, duration);
            expect(pose).not.toBeNull();
            expect(pose!.facingLeft).toBe(true);
        }
    );

    test(
        "#1207 dust kicks up at the start and lands at the end",
        { tag: "@1207" },
        async ({ page }) => {
            // Given the player standing in open ground
            await enterCombatLab(page);
            const { distance: reach, duration } = await dashTuning(page);
            const start = await page.evaluate(() => window.__combatLab!.placeInOpen(300));
            await clearDust(page);
            // When they dash
            await dashToward(page, { x: start.x + 300, y: start.y });
            await settle(page, duration);
            const end = await page.evaluate(() => window.__combatLab!.player());
            // Then one puff kicks up where they started and one lands where they stopped
            const puffs = await dust(page);
            const kick = puffs.find((p) => p.kind === "start");
            const land = puffs.find((p) => p.kind === "end");
            expect(kick).toBeDefined();
            expect(land).toBeDefined();
            expect(distance(kick!, start)).toBeLessThan(reach * 0.5);
            expect(distance(land!, end)).toBeLessThan(reach * 0.5);
        }
    );

    test("#1207 no dust without a dash", { tag: "@1207" }, async ({ page }) => {
        // Given the player standing still
        await enterCombatLab(page);
        await page.evaluate(() => window.__combatLab!.placeInOpen(300));
        await clearDust(page);
        // When a second passes
        await settle(page, 1);
        // Then no dust has appeared
        expect(await dust(page)).toEqual([]);
    });

    test("#1207 a wall halfway stops the dash at the wall", { tag: "@1207" }, async ({ page }) => {
        // Given a wall half a dash ahead of the player
        await enterCombatLab(page);
        const { distance: reach, duration } = await dashTuning(page);
        const gap = Math.round(reach / 2);
        const { player: start, beyond } = await page.evaluate(
            (g) => window.__combatLab!.placeFacingWall(g),
            gap
        );
        // When they dash into it
        await dashToward(page, beyond);
        await settle(page, duration);
        // Then they stop at the wall, short of a full dash
        const moved = distance(start, await page.evaluate(() => window.__combatLab!.player()));
        expect(moved).toBeLessThan(gap + 10);
    });

    test(
        "#1207 the dash button shows the seconds left while it cools",
        { tag: "@1207" },
        async ({ page }) => {
            // Given the player has just dashed
            await enterCombatLab(page);
            const { duration, cooldown } = await dashTuning(page);
            const start = await page.evaluate(() => window.__combatLab!.placeInOpen(300));
            await dashToward(page, { x: start.x + 300, y: start.y });
            await settle(page, duration);
            // Then the Dash button counts down in whole seconds
            const button = page.getByRole("button", { name: "Dash" });
            await expect(button).toHaveText(/^[1-9]$/);
            // And the countdown is gone once it is ready
            await settle(page, cooldown);
            await expect(button).not.toHaveText(/\d/);
        }
    );
});

test.describe("Dash for everyone", () => {
    test(
        "#1207 without God mode, a fight shows the Dash button",
        { tag: "@1207" },
        async ({ page }) => {
            // Given God mode is off
            await openGame(page, false);
            // When they start a new Warrior
            await page.getByRole("button", { name: "Start" }).click();
            await page.getByRole("button", { name: "Select" }).first().click();
            await page.getByRole("button", { name: "Warrior", exact: true }).click();
            // Then the Dash button is on screen
            await expect(page.getByRole("button", { name: "Dash" })).toBeVisible({
                timeout: 15_000,
            });
        }
    );
});
