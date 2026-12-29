import { test } from "@playwright/test";
import { enterCombatLab, expect, player, settle, type Point } from "./support/combat";
import {
    spawnEnemy,
    waitForTelegraph,
    waitForTelegraphGone,
    telegraphs,
} from "./support/telegraph";
import { movePlayerTo } from "./support/1175";
import {
    moveShots,
    placeObstacle,
    spawnCaster,
    waitForShot,
    waitForShotGone,
} from "./support/connects";

// #1223 (combat epic #1167): a telegraphed move must connect to hurt.
// Body moves touch the player, weapon moves reach them past no wall,
// projectiles fly along their line until something stops them, lobs arc over
// obstacles, and ground areas hit whoever stands in them.

/** God mode in a fight on open ground, AI frozen so moves start on cue. */
async function openLab(page: import("@playwright/test").Page): Promise<Point> {
    await enterCombatLab(page);
    const start = await page.evaluate(() => window.__combatLab!.placeInOpen(400));
    await page.evaluate(() => window.__combatLab!.freezeAI(true));
    return start;
}

const east = (from: Point, dx: number): Point => ({ x: from.x + dx, y: from.y });

const trigger = (page: import("@playwright/test").Page, id: number) =>
    page.evaluate((i) => window.__combatLab!.triggerMove(i), id);

/** Waits for the player to be stunned (a body hit lands during the charge). */
const stunnedSoon = (page: import("@playwright/test").Page) =>
    expect.poll(async () => (await player(page)).stunned, { timeout: 2_000 }).toBe(true);

test.describe("Telegraphed moves connect", () => {
    test(
        "#1223 a boar's Charge stopped by an obstacle short of the player does nothing",
        { tag: "@1223" },
        async ({ page }) => {
            // Given a boar winding up its Charge at the player, an obstacle between them
            const start = await openLab(page);
            await placeObstacle(page, east(start, 80));
            const boar = await spawnEnemy(page, "boar", 160);
            const before = (await player(page)).health;
            await trigger(page, boar);
            await waitForTelegraph(page, boar);
            // When the zone fills and the boar charges
            await waitForTelegraphGone(page, boar);
            await settle(page, 0.6);
            // Then the charge stops at the obstacle and the player takes nothing
            const after = await player(page);
            expect(after.health).toBe(before);
            expect(after.stunned).toBe(false);
            const stopped = await page.evaluate((i) => window.__combatLab!.enemy(i), boar);
            expect(stopped!.x).toBeGreaterThan(start.x + 80);
        }
    );

    test(
        "#1223 a boar's Charge with a clear path hits and stuns the player it reaches",
        { tag: "@1223" },
        async ({ page }) => {
            // Given a boar winding up its Charge at the player, nothing between them
            await openLab(page);
            const boar = await spawnEnemy(page, "boar", 160);
            const before = (await player(page)).health;
            await trigger(page, boar);
            await waitForTelegraph(page, boar);
            // When it charges into them
            await waitForTelegraphGone(page, boar);
            // Then they take the hit and are stunned
            await stunnedSoon(page);
            expect((await player(page)).health).toBeLessThan(before);
        }
    );

    test(
        "#1223 a weapon move does not reach a player behind a wall",
        { tag: "@1223" },
        async ({ page }) => {
            // Given a weapon move whose zone covers the player, with a wall between them
            const start = await openLab(page);
            await placeObstacle(page, east(start, 45));
            const caster = await spawnCaster(page, "weapon", 90);
            const before = (await player(page)).health;
            await trigger(page, caster);
            const shown = await waitForTelegraph(page, caster);
            expect(shown.coversPlayer).toBe(true);
            // When the zone fills
            await waitForTelegraphGone(page, caster);
            await settle(page, 0.3);
            // Then the wall blocks it and the player takes nothing
            expect((await player(page)).health).toBe(before);
        }
    );

    test(
        "#1223 a weapon move hits a player in reach with nothing between",
        { tag: "@1223" },
        async ({ page }) => {
            // Given a weapon move whose zone covers the player, nothing between them
            await openLab(page);
            const caster = await spawnCaster(page, "weapon", 90);
            const before = (await player(page)).health;
            await trigger(page, caster);
            await waitForTelegraph(page, caster);
            // When the zone fills
            await waitForTelegraphGone(page, caster);
            await settle(page, 0.3);
            // Then the player takes the hit
            expect((await player(page)).health).toBeLessThan(before);
        }
    );

    test(
        "#1223 a projectile is stopped by an obstacle on its line",
        { tag: "@1223" },
        async ({ page }) => {
            // Given a projectile move aimed at the player, an obstacle on its line
            const start = await openLab(page);
            await placeObstacle(page, east(start, 110));
            const caster = await spawnCaster(page, "projectile", 220);
            const before = (await player(page)).health;
            await trigger(page, caster);
            await waitForTelegraph(page, caster);
            // When it is launched
            await waitForShot(page, caster);
            await waitForShotGone(page, caster);
            await settle(page, 0.2);
            // Then it stops at the obstacle and the player takes nothing
            expect((await player(page)).health).toBe(before);
        }
    );

    test(
        "#1223 a projectile with a clear line hits the player",
        { tag: "@1223" },
        async ({ page }) => {
            // Given a projectile move aimed at the player, nothing on its line
            await openLab(page);
            const caster = await spawnCaster(page, "projectile", 220);
            const before = (await player(page)).health;
            await trigger(page, caster);
            await waitForTelegraph(page, caster);
            // When it is launched and reaches them
            await waitForShot(page, caster);
            await waitForShotGone(page, caster);
            await settle(page, 0.2);
            // Then they take the hit
            expect((await player(page)).health).toBeLessThan(before);
        }
    );

    test(
        "#1223 stepping off a projectile's line after it is launched dodges it",
        { tag: "@1223" },
        async ({ page }) => {
            // Given a projectile launched at the player along a clear line
            const start = await openLab(page);
            const caster = await spawnCaster(page, "projectile", 220);
            const before = (await player(page)).health;
            await trigger(page, caster);
            await waitForTelegraph(page, caster);
            await waitForShot(page, caster);
            // When the player steps off the line
            await movePlayerTo(page, { x: start.x, y: start.y - 80 });
            await waitForShotGone(page, caster);
            await settle(page, 0.2);
            // Then it flies past and they take nothing
            expect((await player(page)).health).toBe(before);
            expect(await moveShots(page)).toEqual([]);
        }
    );

    test(
        "#1223 a lob arcs over an obstacle and hits the player where it lands",
        { tag: "@1223" },
        async ({ page }) => {
            // Given a lob aimed at the player, an obstacle between them
            const start = await openLab(page);
            await placeObstacle(page, east(start, 100));
            const caster = await spawnCaster(page, "lob", 200);
            const before = (await player(page)).health;
            await trigger(page, caster);
            await waitForTelegraph(page, caster);
            // When it is thrown and lands
            await waitForShot(page, caster);
            await waitForShotGone(page, caster);
            await settle(page, 0.2);
            // Then the player in its zone takes the hit
            expect((await player(page)).health).toBeLessThan(before);
        }
    );

    test(
        "#1223 a ground area hits the player in it whatever stands between",
        { tag: "@1223" },
        async ({ page }) => {
            // Given an area move on the player, an obstacle between them and the caster
            const start = await openLab(page);
            await placeObstacle(page, east(start, 100));
            const caster = await spawnCaster(page, "area", 200);
            const before = (await player(page)).health;
            await trigger(page, caster);
            const shown = await waitForTelegraph(page, caster);
            expect(shown.coversPlayer).toBe(true);
            // When the zone fills
            await waitForTelegraphGone(page, caster);
            await settle(page, 0.2);
            // Then the player takes the hit
            expect((await player(page)).health).toBeLessThan(before);
            expect((await telegraphs(page)).some((t) => t.enemy === caster)).toBe(false);
        }
    );
});
