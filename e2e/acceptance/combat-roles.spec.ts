import { test } from "@playwright/test";
import {
    distance,
    enterCombatLab,
    expect,
    openCombatLab,
    openGame,
    player,
    startFight,
} from "./support/combat";
import {
    angleBetween,
    bearing,
    inContact,
    roster,
    sample,
    spawnAt,
    standInOpen,
    type EnemyView,
} from "./support/roles";

// Smarter enemy combat (epic #1167): enemy roles and surround (#1174).
// Roles come from each species' config: ogre is a brute, ghoul a skirmisher,
// imp ranged, fairy a support. Positions are world px; "in contact" means close
// enough to hit (the enemy's reach plus a little slack).

const at = (x: number, y: number) => ({ x, y });

test.describe("Enemy roles", () => {
    test(
        "#1174 no more than 3 melee enemies are in contact at once",
        { tag: "@1174" },
        async ({ page }) => {
            // Given 5 melee enemies chasing the player
            await enterCombatLab(page);
            await standInOpen(page);
            for (const offset of [at(200, 0), at(-200, 0), at(0, 200), at(0, -200), at(150, 150)])
                await spawnAt(page, "ghoul", offset);
            await page.waitForTimeout(3000);
            // When the fight runs for 6 more seconds
            const frames = await sample(page, 6000, 250, async () => ({
                me: await player(page),
                enemies: await roster(page),
            }));
            // Then no more than 3 are ever in contact
            const contacts = frames.map(
                ({ me, enemies }) => enemies.filter((e) => inContact(e, me)).length
            );
            expect(Math.max(...contacts)).toBeLessThanOrEqual(3);
            // And the fight is real: at some point 3 are in contact
            expect(Math.max(...contacts)).toBe(3);
            // And the rest hold just outside (within 150px of contact), not wandering off
            for (const { me, enemies } of frames)
                for (const e of enemies) expect(distance(e, me)).toBeLessThanOrEqual(e.reach + 150);
        }
    );

    test("#1174 melee enemies spread to different sides", { tag: "@1174" }, async ({ page }) => {
        // Given 3 melee enemies that all start on the same side of the player
        await enterCombatLab(page);
        await standInOpen(page);
        for (const offset of [at(200, -20), at(200, 0), at(200, 20)])
            await spawnAt(page, "ghoul", offset);
        // When they reach the player (ghouls walk 40px/s, so give them time to flank)
        await page.waitForTimeout(7000);
        const me = await player(page);
        const close = (await roster(page)).filter((e) => inContact(e, me));
        // Then each is in contact from a different side, at least 60° apart
        expect(close).toHaveLength(3);
        const sides = close.map((e) => bearing(me, e));
        sides.forEach((a, i) =>
            sides.slice(i + 1).forEach((b) => expect(angleBetween(a, b)).toBeGreaterThanOrEqual(60))
        );
    });

    test("#1174 a support stays behind its brute", { tag: "@1174" }, async ({ page }) => {
        // Given a brute and a support in a fight with the player
        await enterCombatLab(page);
        await standInOpen(page);
        const bruteId = await spawnAt(page, "ogre", at(150, 0));
        const supportId = await spawnAt(page, "fairy", at(150, 60));
        await page.waitForTimeout(3000);
        // When the fight runs for 3 more seconds
        const frames = await sample(page, 3000, 250, async () => ({
            me: await player(page),
            enemies: await roster(page),
        }));
        // Then the support is always on the far side of the brute from the player
        for (const { me, enemies } of frames) {
            const brute = enemies.find((e) => e.id === bruteId)!;
            const support = enemies.find((e) => e.id === supportId)!;
            expect(distance(support, me)).toBeGreaterThan(distance(brute, me) + 30);
            expect(angleBetween(bearing(me, brute), bearing(me, support))).toBeLessThanOrEqual(45);
        }
    });

    test("#1174 a targeted support moves away", { tag: "@1174" }, async ({ page }) => {
        // Given a support fighting the player
        await enterCombatLab(page);
        await standInOpen(page);
        const id = await spawnAt(page, "fairy", at(120, 0));
        await page.waitForTimeout(1500);
        const before = distance((await roster(page)).find((e) => e.id === id)!, await player(page));
        // When the player, rooted so they can't chase it, targets it
        await page.evaluate((i) => {
            window.__combatLab!.controlPlayer("root", 3);
            window.__combatLab!.targetEnemy(i);
        }, id);
        // Then within 3s it runs at least 60px further away than before
        await expect
            .poll(
                async () =>
                    distance((await roster(page)).find((e) => e.id === id)!, await player(page)),
                { timeout: 3000, intervals: [100] }
            )
            .toBeGreaterThan(before + 60);
    });

    test("#1174 a ranged enemy keeps its distance", { tag: "@1174" }, async ({ page }) => {
        // Given a ranged enemy that starts close to the player
        await enterCombatLab(page);
        await standInOpen(page);
        const id = await spawnAt(page, "imp", at(80, 0));
        await page.waitForTimeout(1500);
        // When the fight runs for 4 seconds
        const frames = await sample(page, 4000, 250, async () => ({
            me: await player(page),
            imp: (await roster(page)).find((e) => e.id === id)!,
        }));
        // Then it never closes to melee: always past 60% of its reach, and still in range to shoot
        for (const { me, imp } of frames) {
            expect(distance(imp, me)).toBeGreaterThan(imp.reach * 0.6);
            expect(distance(imp, me)).toBeLessThanOrEqual(imp.reach + 20);
        }
    });

    test("#1174 a taunt beats every role", { tag: "@1174" }, async ({ page }) => {
        // Given a brute, a skirmisher, a ranged enemy and a support fighting the player
        await enterCombatLab(page);
        await standInOpen(page);
        for (const [species, offset] of [
            ["ogre", at(150, 0)],
            ["ghoul", at(0, 150)],
            ["imp", at(-150, 0)],
            ["fairy", at(0, -150)],
        ] as const)
            await spawnAt(page, species, offset);
        await page.waitForTimeout(1500);
        // When a minion taunts them
        await page.evaluate(() => window.__combatLab!.summonTaunter({ x: 250, y: 250 }));
        await page.waitForTimeout(2500);
        // Then every one of them goes for the minion
        const enemies = await roster(page);
        expect(enemies).toHaveLength(4);
        for (const e of enemies) expect(e.foe, e.species).toBe("minion");
        // And the melee ones are next to it, not holding back by role
        const minion = (await page.evaluate(() => window.__combatLab!.taunter()))!;
        for (const e of enemies.filter((x) => x.species === "ogre" || x.species === "ghoul"))
            expect(distance(e, minion), e.species).toBeLessThanOrEqual(e.reach + 40);
    });
});

test.describe("Combat lab", () => {
    test(
        "#1174 the telegraph overlay shows each enemy's role and state",
        { tag: "@1174" },
        async ({ page }) => {
            // Given Telegraph overlay switched on in Combat lab
            await openGame(page, true);
            const labGroup = await openCombatLab(page);
            await labGroup.getByRole("button", { name: /telegraph overlay/i }).click();
            await startFight(page);
            await standInOpen(page);
            // When one enemy of each role joins the fight
            for (const [species, offset] of [
                ["ogre", at(150, 0)],
                ["ghoul", at(0, 150)],
                ["imp", at(-150, 0)],
                ["fairy", at(0, -150)],
            ] as const)
                await spawnAt(page, species, offset);
            await page.waitForTimeout(1500);
            // Then the overlay labels every enemy with its role and what it is doing
            const enemies: EnemyView[] = await roster(page);
            const labels = await page.evaluate(() => window.__combatLab!.overlayLabels());
            const roleOf = Object.fromEntries(enemies.map((e) => [e.species, e.role]));
            expect(roleOf).toEqual({
                ogre: "brute",
                ghoul: "skirmisher",
                imp: "ranged",
                fairy: "support",
            });
            expect(enemies).toHaveLength(4);
            for (const e of enemies)
                expect(labels).toContainEqual({ id: e.id, role: e.role, state: e.state });
        }
    );

    test("#1174 the overlay is off by default", { tag: "@1174" }, async ({ page }) => {
        // Given a fight with Combat lab left as it starts
        await enterCombatLab(page);
        await standInOpen(page);
        await spawnAt(page, "ghoul", at(150, 0));
        // Then the overlay draws nothing
        expect(await page.evaluate(() => window.__combatLab!.overlayLabels())).toEqual([]);
    });
});
