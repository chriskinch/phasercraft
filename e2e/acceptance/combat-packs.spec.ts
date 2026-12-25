import { test } from "@playwright/test";
import {
    distance,
    enterCombatLab,
    expect,
    openCombatLab,
    openGame,
    player,
} from "./support/combat";
import {
    dragEnemy,
    packMembers,
    packMember,
    hitEnemy,
    holdOff,
    moveSleeper,
    clock,
    movePlayerTo,
    inSandbox,
    spawnLoner,
    spawnPack,
} from "./support/1175";

// Pack tactics (#1175, combat epic #1167): pack alert, leash and the Combat
// lab's Spawn pack tool. One scenario per test. Focus and break off need the
// roles from #1174 and get their own scenarios once those land.
//
// Spec values: packmates within 300px join 0.2-0.6s after the alert; any enemy
// within 150px of a hit joins; an enemy leashes past 700px from its spawn or
// after 8s without hitting or being hit; minibosses never leash.

// A plain melee species with no signature move, so nothing but the rules
// under test can make it land a hit from range.
const SPECIES = "skeleton";

test.describe("Pack alert", () => {
    test(
        "#1175 hitting one sleeping pack member brings the rest of its pack in",
        { tag: "@1175" },
        async ({ page }) => {
            // Given a sleeping pack of 4, out of sight of the player
            await enterCombatLab(page);
            const pack = await spawnPack(page, { species: SPECIES, size: 4, distance: 500 });
            await page.waitForTimeout(500);
            for (const e of await packMembers(page, pack)) expect(e.mood).toBe("idle");
            // When the player hits one of them
            const [struck, ...rest] = pack;
            const hitAt = await hitEnemy(page, struck!, 0.1);
            await page.waitForTimeout(1000);
            // Then the one hit comes for the player at once, from beyond its sight
            const hit = await packMember(page, struck!);
            expect(hit.mood).toBe("engaged");
            expect(hit.engagedAt! - hitAt).toBeLessThan(0.1);
            // And each of the other 3 joins 0.2 to 0.6s after the hit
            for (const e of await packMembers(page, rest)) {
                expect(e.mood).toBe("engaged");
                expect(e.engagedAt! - hitAt).toBeGreaterThanOrEqual(0.15);
                expect(e.engagedAt! - hitAt).toBeLessThanOrEqual(0.7);
            }
        }
    );

    test(
        "#1175 a pack member seeing the player brings the rest of its pack in",
        { tag: "@1175" },
        async ({ page }) => {
            // Given a sleeping pack of 4, out of sight of the player
            await enterCombatLab(page);
            const pack = await spawnPack(page, { species: SPECIES, size: 4, distance: 600 });
            const members = await packMembers(page, pack);
            const me = await player(page);
            const nearest = members.reduce((a, b) => (distance(a, me) <= distance(b, me) ? a : b));
            // When the player steps into sight of the nearest member (150px off)
            const d = distance(nearest, me);
            await movePlayerTo(page, {
                x: me.x + ((nearest.x - me.x) / d) * (d - 150),
                y: me.y + ((nearest.y - me.y) / d) * (d - 150),
            });
            await page.waitForTimeout(1500);
            // Then the whole pack is fighting, all within 0.6s of the first
            const after = await packMembers(page, pack);
            for (const e of after) expect(e.mood).toBe("engaged");
            const times = after.map((e) => e.engagedAt!);
            expect(Math.max(...times) - Math.min(...times)).toBeLessThanOrEqual(0.7);
        }
    );

    test(
        "#1175 a packmate more than 300px from the alert stays asleep",
        { tag: "@1175" },
        async ({ page }) => {
            // Given a sleeping pack of 4, one of them wandered 400px from the rest
            await enterCombatLab(page);
            const [struck, ...rest] = await spawnPack(page, {
                species: SPECIES,
                size: 4,
                distance: 700,
            });
            const s = await packMember(page, struck!);
            const straggler = rest[0]!;
            const me = await player(page);
            // Away from the player too, so it can't see them.
            const away = distance(s, me) || 1;
            await moveSleeper(page, straggler, {
                x: s.x + ((s.x - me.x) / away) * 400,
                y: s.y + ((s.y - me.y) / away) * 400,
            });
            // When the player hits one at the other end
            await hitEnemy(page, struck!, 0.1);
            await page.waitForTimeout(1500);
            // Then the straggler sleeps on
            expect((await packMember(page, straggler)).mood).toBe("idle");
        }
    );

    test(
        "#1175 an enemy of another pack close to a hit joins in; one further off does not",
        { tag: "@1175" },
        async ({ page }) => {
            // Given a sleeping enemy, a lone enemy 100px from it and another 400px from it
            await enterCombatLab(page);
            const [struck] = await spawnPack(page, { species: SPECIES, size: 1, distance: 700 });
            const s = await packMember(page, struck!);
            const me = await player(page);
            const away = distance(s, me) || 1;
            const ux = (s.x - me.x) / away;
            const uy = (s.y - me.y) / away;
            // Both on the far side of it from the player, out of the player's sight.
            const near = await spawnLoner(page, {
                species: SPECIES,
                at: { x: s.x + ux * 100, y: s.y + uy * 100 },
            });
            const far = await spawnLoner(page, {
                species: SPECIES,
                at: { x: s.x + ux * 400, y: s.y + uy * 400 },
            });
            await page.waitForTimeout(500);
            // When the player hits the first one
            await hitEnemy(page, struck!, 0.1);
            await page.waitForTimeout(1500);
            // Then the one 100px away joins the fight
            expect((await packMember(page, near)).mood).toBe("engaged");
            // And the one 400px away sleeps on
            expect((await packMember(page, far)).mood).toBe("idle");
        }
    );
});

test.describe("Leash", () => {
    test(
        "#1175 an enemy dragged more than 700px from its spawn walks back and heals",
        { tag: "@1175" },
        async ({ page }) => {
            test.setTimeout(90_000);
            // Given a hurt enemy fighting the player
            await enterCombatLab(page);
            const [id] = await spawnPack(page, { species: SPECIES, size: 1, distance: 400 });
            await hitEnemy(page, id!, 0.4);
            await page.waitForTimeout(300);
            const hurt = await packMember(page, id!);
            expect(hurt.mood).toBe("engaged");
            expect(hurt.health).toBeLessThan(hurt.maxHealth);
            // When it is dragged 750px from where it spawned
            await dragEnemy(page, id!, 750);
            // Then it gives up the chase
            await expect.poll(async () => (await packMember(page, id!)).mood).toBe("leashing");
            // And walks back to its spawn
            await expect
                .poll(
                    async () => {
                        const e = await packMember(page, id!);
                        return distance(e, e.home);
                    },
                    { timeout: 40_000 }
                )
                .toBeLessThan(60);
            // And is at full health
            const home = await packMember(page, id!);
            expect(home.health).toBe(home.maxHealth);
        }
    );

    test(
        "#1175 an enemy that goes 8s without hitting or being hit walks back",
        { tag: "@1175" },
        async ({ page }) => {
            test.setTimeout(90_000);
            // Given an enemy fighting the player, last hit at a known time
            await enterCombatLab(page);
            const [id] = await spawnPack(page, { species: SPECIES, size: 1, distance: 400 });
            const hitAt = await hitEnemy(page, id!, 0.1);
            // When the player stays just out of its reach, close to its spawn
            await holdOff(page, id!, 180, 6);
            // Then it is still chasing at 6s
            expect((await packMember(page, id!)).mood).toBe("engaged");
            // And gives up about 8s after the last hit
            let leashedAt = 0;
            const end = Date.now() + 6000;
            while (Date.now() < end) {
                await holdOff(page, id!, 180, 0.2);
                if ((await packMember(page, id!)).mood === "leashing") {
                    leashedAt = await clock(page);
                    break;
                }
            }
            expect(leashedAt - hitAt).toBeGreaterThanOrEqual(7.5);
            expect(leashedAt - hitAt).toBeLessThanOrEqual(9.5);
        }
    );

    test(
        "#1175 a leashing enemy ignores the player and can't be hurt",
        { tag: "@1175" },
        async ({ page }) => {
            // Given an enemy walking back to its spawn
            await enterCombatLab(page);
            const [id] = await spawnPack(page, { species: SPECIES, size: 1, distance: 400 });
            await hitEnemy(page, id!, 0.4);
            await page.waitForTimeout(300);
            await dragEnemy(page, id!, 750);
            await expect.poll(async () => (await packMember(page, id!)).mood).toBe("leashing");
            const before = await packMember(page, id!);
            // When the player hits it
            await hitEnemy(page, id!, 0.3);
            await page.waitForTimeout(300);
            // Then it takes no damage and keeps walking back
            const after = await packMember(page, id!);
            expect(after.health).toBeGreaterThanOrEqual(before.health);
            expect(after.mood).toBe("leashing");
            expect(distance(after, after.home)).toBeLessThan(distance(before, before.home));
        }
    );

    test("#1175 a miniboss never leashes", { tag: "@1175" }, async ({ page }) => {
        test.setTimeout(90_000);
        // Given a miniboss fighting the player
        await enterCombatLab(page);
        const me = await player(page);
        const id = await spawnLoner(page, {
            species: SPECIES,
            at: { x: me.x + 300, y: me.y },
            miniboss: true,
        });
        await hitEnemy(page, id, 0.05);
        await page.waitForTimeout(300);
        // When it is dragged 1000px from its spawn
        await dragEnemy(page, id, 1000);
        // And then goes 9s without hitting or being hit
        await holdOff(page, id, 180, 9);
        // Then it is still chasing the player, far from its spawn
        const e = await packMember(page, id);
        expect(e.miniboss).toBe(true);
        expect(e.mood).toBe("engaged");
        expect(distance(e, e.home)).toBeGreaterThan(700);
    });
});

test.describe("Combat lab: Spawn pack", () => {
    test(
        "#1175 Combat lab has a Spawn pack tool with species and mixed packs",
        { tag: "@1175" },
        async ({ page }) => {
            // Given God mode is on
            await openGame(page, true);
            // When the player opens Settings
            const lab = await openCombatLab(page);
            // Then the Combat lab offers Spawn pack, with a mixed pack or any species
            const tool = lab.getByRole("group", { name: "Spawn pack" });
            await expect(tool).toBeVisible();
            const choice = tool.getByRole("combobox");
            await expect(choice.locator("option", { hasText: "Mixed pack" })).toHaveCount(1);
            await expect(choice.locator("option", { hasText: SPECIES })).toHaveCount(1);
            await expect(tool.getByRole("button", { name: "Spawn" })).toBeVisible();
        }
    );

    test(
        "#1175 Spawn pack brings a sleeping pack of one species a short way off, in the sandbox",
        { tag: "@1175" },
        async ({ page }) => {
            // Given the player in a fight in Combat lab
            await enterCombatLab(page);
            const me = await player(page);
            // When they spawn a skeleton pack of 5, 450px off
            const pack = await spawnPack(page, { species: SPECIES, size: 5, distance: 450 });
            await page.waitForTimeout(1000);
            // Then 5 skeletons stand together, one pack, asleep, 300-600px away
            const members = await packMembers(page, pack);
            expect(members).toHaveLength(5);
            for (const e of members) {
                expect(e.species).toBe(SPECIES);
                expect(e.pack).not.toBeNull();
                expect(e.pack).toBe(members[0]!.pack);
                expect(e.mood).toBe("idle");
                expect(distance(e, me)).toBeGreaterThan(300);
                expect(distance(e, me)).toBeLessThan(600);
            }
            // And the game is in the playtest sandbox, so no real save changes
            expect(await inSandbox(page)).toBe(true);
        }
    );

    test("#1175 Spawn pack can bring a mixed pack", { tag: "@1175" }, async ({ page }) => {
        // Given the player in a fight in Combat lab
        await enterCombatLab(page);
        // When they spawn a mixed pack of 6
        const pack = await spawnPack(page, { species: "mixed", size: 6, distance: 450 });
        // Then it is one pack of at least 2 species
        const members = await packMembers(page, pack);
        expect(members).toHaveLength(6);
        expect(new Set(members.map((e) => e.pack)).size).toBe(1);
        expect(new Set(members.map((e) => e.species)).size).toBeGreaterThanOrEqual(2);
    });
});
