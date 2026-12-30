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
} from "./support/combat";
import {
    enemy,
    spawnEnemy,
    waitForTelegraph,
    waitForTelegraphGone,
    watch,
} from "./support/telegraph";

// Smarter enemy combat (epic #1167): the telegraph framework and its reference
// move, the boar's Charge (#1170). One scenario per test, tagged with its issue.
// Windups are provisional until Chris's playtest, so specs read them from the
// game's tuning rather than hard-coding them.

/** God mode, in a fight, a boar 100px east of the player in open ground. */
async function boarInReach(page: import("@playwright/test").Page) {
    await enterCombatLab(page);
    const start = await page.evaluate(() => window.__combatLab!.placeInOpen(400));
    const boar = await spawnEnemy(page, "boar", 100);
    return { start, boar };
}

test.describe("Telegraphed moves", () => {
    test(
        "#1170 a boar in reach telegraphs a line that fills before it hits",
        { tag: "@1170" },
        async ({ page }) => {
            // Given a boar in reach with its move ready
            const { boar } = await boarInReach(page);
            const windup = await page.evaluate(() => window.__combatLab!.windupOf("boar"));
            // When its move comes off cooldown
            const shown = await waitForTelegraph(page, boar);
            // Then a line zone appears
            expect(shown.shape).toBe("line");
            expect(shown.windup).toBeCloseTo(windup, 2);
            // And it fills over the windup, with no hit until it is full
            const samples = await watch(page, windup + 0.5);
            const mine = samples.flatMap((s) => {
                const zone = s.telegraphs.find((t) => t.enemy === boar);
                return zone ? [{ t: s.t, health: s.health, fill: zone.fill }] : [];
            });
            expect(mine.length).toBeGreaterThan(5);
            const first = mine[0]!;
            const last = mine[mine.length - 1]!;
            mine.reduce((prev, next) => {
                expect(next.fill).toBeGreaterThanOrEqual(prev.fill);
                return next;
            });
            expect(first.fill).toBeLessThan(0.5);
            expect(last.t - first.t).toBeLessThan(windup + 0.1);
            for (const s of mine) expect(s.health).toBe(first.health);
        }
    );

    test(
        "#1170 a player inside the zone when it fills takes the hit and is stunned",
        { tag: "@1170" },
        async ({ page }) => {
            // Given a boar winding up its Charge at the player
            const { boar } = await boarInReach(page);
            const shown = await waitForTelegraph(page, boar);
            expect(shown.coversPlayer).toBe(true);
            const before = (await player(page)).health;
            // When the player stays in the zone until it fills
            await waitForTelegraphGone(page, boar);
            // Then they take the move's damage and are stunned
            const after = await player(page);
            expect(after.health).toBeLessThan(before);
            expect(after.stunned).toBe(true);
            // And the stun wears off after about half a second
            await settle(page, 0.6);
            expect((await player(page)).stunned).toBe(false);
        }
    );

    test(
        "#1170 dashing out of the zone during the windup takes nothing",
        { tag: "@1170" },
        async ({ page }) => {
            // Given a boar winding up its Charge at the player
            const { start, boar } = await boarInReach(page);
            // (Read up front: the 0.8s windup is short next to a slow CI
            // runner's round trips.)
            const { duration } = await dashTuning(page);
            const before = (await player(page)).health;
            await waitForTelegraph(page, boar);
            // When the player dashes sideways out of the line
            await dashToward(page, { x: start.x, y: start.y - 300 });
            // The zone is still filling when the player is out of it
            await page.waitForFunction(
                (i) =>
                    window.__combatLab!.telegraphs().find((t) => t.enemy === i)?.coversPlayer ===
                    false,
                boar,
                { polling: 16, timeout: duration * 1000 + 500 }
            );
            await waitForTelegraphGone(page, boar);
            // Then they take no damage and are not stunned
            const after = await player(page);
            expect(after.health).toBe(before);
            expect(after.stunned).toBe(false);
        }
    );

    test(
        "#1170 a player still dodging when the zone fills is missed",
        { tag: "@1170" },
        async ({ page }) => {
            // Given a dash that barely moves but dodges for a long time
            const { start, boar } = await boarInReach(page);
            await page.evaluate(() =>
                window.__combatLab!.tuneDash({ distance: 5, dodgeWindow: 3 })
            );
            await waitForTelegraph(page, boar);
            const before = (await player(page)).health;
            // When the player dashes but stays inside the zone as it fills
            await dashToward(page, { x: start.x, y: start.y - 300 });
            await waitForTelegraphGone(page, boar);
            // Then the move misses them
            const after = await player(page);
            expect(after.health).toBe(before);
            expect(after.stunned).toBe(false);
        }
    );

    test("#1170 the boar charges along the line to its end", { tag: "@1170" }, async ({ page }) => {
        // Given a boar winding up its Charge at the player, 100px away
        const { start, boar } = await boarInReach(page);
        await waitForTelegraph(page, boar);
        const from = (await enemy(page, boar))!;
        // When the zone fills
        await waitForTelegraphGone(page, boar);
        await settle(page, 0.5);
        // Then the boar has run the 200px line, past the player's spot
        const to = (await enemy(page, boar))!;
        expect(distance(from, to)).toBeGreaterThan(180);
        expect(distance(from, to)).toBeLessThan(220);
        expect(to.x).toBeLessThan(start.x);
    });

    for (const effect of ["stun", "freeze", "knockback"] as const) {
        test(
            `#1170 a ${effect} during the windup cancels the move and starts its cooldown`,
            { tag: "@1170" },
            async ({ page }) => {
                // Given a boar winding up its Charge at the player
                const { boar } = await boarInReach(page);
                await waitForTelegraph(page, boar);
                // When the boar is stunned, frozen or knocked back
                await page.evaluate(([id, e]) => window.__combatLab!.interruptEnemy(id, e), [
                    boar,
                    effect,
                ] as const);
                // Then the telegraph goes at once and the player is not hit
                await waitForTelegraphGone(page, boar, 200);
                await settle(page, 0.5);
                // (only the move's stun is checked: an auto-attack may still land)
                expect((await player(page)).stunned).toBe(false);
                // And the move is on cooldown
                expect((await enemy(page, boar))!.moveCooldown).toBeGreaterThan(5);
            }
        );
    }

    test(
        "#1170 a pack of 3 ready boars shows at most 2 telegraphs at once",
        { tag: "@1170" },
        async ({ page }) => {
            // Given 3 boars in reach, all with their move ready
            await enterCombatLab(page);
            await page.evaluate(() => window.__combatLab!.placeInOpen(500));
            const boars = [
                await spawnEnemy(page, "boar", 90),
                await spawnEnemy(page, "boar", 110),
                await spawnEnemy(page, "boar", 130),
            ];
            const windup = await page.evaluate(() => window.__combatLab!.windupOf("boar"));
            // When they fight the player
            const samples = await watch(page, 3 * windup + 3);
            // Then no more than 2 telegraphs ever show at once
            for (const s of samples) expect(s.telegraphs.length).toBeLessThanOrEqual(2);
            // And the third waits its turn rather than skipping its move
            const seen = new Set(samples.flatMap((s) => s.telegraphs.map((t) => t.enemy)));
            for (const b of boars) expect(seen.has(b)).toBe(true);
        }
    );

    test("#1170 a boar out of reach holds its move", { tag: "@1170" }, async ({ page }) => {
        // Given a boar 400px away, out of its Charge's 200px reach
        await enterCombatLab(page);
        await page.evaluate(() => window.__combatLab!.placeInOpen(600));
        const boar = await spawnEnemy(page, "boar", 400);
        // When it has not yet closed in
        const samples = await watch(page, 0.3);
        // Then it shows no telegraph
        for (const s of samples) {
            expect(s.telegraphs.some((t) => t.enemy === boar)).toBe(false);
        }
    });
});

test.describe("Combat lab: signature moves", () => {
    test(
        "#1170 God mode shows windup tuning in the Combat lab",
        { tag: "@1170" },
        async ({ page }) => {
            // Given God mode on
            await openGame(page, true);
            // When the player opens Settings
            const lab = await openCombatLab(page);
            // Then the Combat lab has a global windup slider and a per-species one
            await expect(lab.getByRole("slider", { name: /windup \(all\)/i })).toBeVisible();
            await expect(lab.getByRole("combobox", { name: /windup species/i })).toBeVisible();
            await expect(lab.getByRole("slider", { name: /species windup/i })).toBeVisible();
        }
    );

    test(
        "#1170 the global and species windup multipliers stack",
        { tag: "@1170" },
        async ({ page }) => {
            // Given the boar's base windup
            await enterCombatLab(page);
            const base = await page.evaluate(() => window.__combatLab!.windupOf("boar"));
            await page.goto("/");
            // When the global windup is 1.5x and the boar's is 1.2x
            const lab = await openCombatLab(page);
            await lab.getByRole("slider", { name: /windup \(all\)/i }).fill("1.5");
            await lab.getByRole("combobox", { name: /windup species/i }).selectOption("boar");
            await lab.getByRole("slider", { name: /species windup/i }).fill("1.2");
            await startFight(page);
            // Then the boar's telegraph lasts 1.8x its base windup
            await page.evaluate(() => window.__combatLab!.placeInOpen(400));
            const boar = await spawnEnemy(page, "boar", 100);
            const shown = await waitForTelegraph(page, boar);
            expect(shown.windup).toBeCloseTo(base * 1.8, 2);
        }
    );

    test(
        "#1170 a windup never drops below the dodge window plus 0.3s",
        { tag: "@1170" },
        async ({ page }) => {
            // Given the global windup turned right down
            await openGame(page, true);
            const lab = await openCombatLab(page);
            await lab.getByRole("slider", { name: /windup \(all\)/i }).fill("0.1");
            await startFight(page);
            // When a boar telegraphs
            const { dodgeWindow } = await dashTuning(page);
            await page.evaluate(() => window.__combatLab!.placeInOpen(400));
            const boar = await spawnEnemy(page, "boar", 100);
            const shown = await waitForTelegraph(page, boar);
            // Then its windup is held at the floor
            expect(shown.windup).toBeCloseTo(dodgeWindow + 0.3, 2);
        }
    );

    test(
        "#1170 Copy values includes windup changes",
        { tag: "@1170" },
        async ({ page, context }) => {
            await context.grantPermissions(["clipboard-read", "clipboard-write"]);
            // Given the global windup at 1.5x and the boar's at 1.2x
            await openGame(page, true);
            const lab = await openCombatLab(page);
            await lab.getByRole("slider", { name: /windup \(all\)/i }).fill("1.5");
            await lab.getByRole("combobox", { name: /windup species/i }).selectOption("boar");
            await lab.getByRole("slider", { name: /species windup/i }).fill("1.2");
            // When the player presses Copy values
            await lab.getByRole("button", { name: /copy values/i }).click();
            // Then the clipboard holds exactly those changes
            const copied = JSON.parse(await page.evaluate(() => navigator.clipboard.readText()));
            expect(copied).toEqual({ windup: { global: 1.5, species: { boar: 1.2 } } });
        }
    );

    test(
        "#1170 Trigger move makes the nearest enemy start its move now",
        { tag: "@1170" },
        async ({ page }) => {
            // Given a boar whose move is on cooldown
            const { boar } = await boarInReach(page);
            await waitForTelegraph(page, boar);
            await waitForTelegraphGone(page, boar);
            expect((await enemy(page, boar))!.moveCooldown).toBeGreaterThan(1);
            // When the player presses T (Trigger move) in a God-mode fight
            await page.keyboard.press("t");
            // Then the boar starts its move at once
            await waitForTelegraph(page, boar, 200);
        }
    );
});
