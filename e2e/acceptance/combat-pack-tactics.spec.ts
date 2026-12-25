import type { Page } from "@playwright/test";
import { test } from "@playwright/test";
import { distance, enterCombatLab, expect, player } from "./support/combat";
import { hitEnemy, packMember, packMembers, spawnLoner, spawnPack } from "./support/1175";
import {
    between,
    breakingOff,
    centre,
    keepPlayerAlive,
    summonMinion,
    targetOf,
} from "./support/1175-tactics";

// Pack focus and break off (#1175, combat epic #1167). One scenario per test.
//
// Spec values: a pack goes for the player's minion with the least health only
// when that minion is closer to the enemy than the player is. A support or
// skirmisher below 25% health breaks off for about 3s (2.5-4s), backing away
// behind a packmate, if a packmate is fighting within 300px; then it returns.
// It breaks off once per fight. Brutes and ranged enemies never break off.

// Plain species (no signature move) for each role, so only the rules under
// test move them.
const SKIRMISHER = "skeleton";
const SUPPORT = "fairy";
const BRUTE = "golem";

/** Wakes a sleeping pack by hitting one member lightly, then lets it close in. */
async function wakePack(page: Page, ids: number[], seconds = 2): Promise<void> {
    await hitEnemy(page, ids[0]!, 0.05);
    await page.waitForTimeout(seconds * 1000);
}

/**
 * Samples `seconds` of the fight every 100ms, returning whether `id` was
 * breaking off at each sample, and its distance to the player beside its
 * nearest fighting packmate's.
 */
async function watch(page: Page, id: number, mates: number[], seconds: number) {
    const samples: { at: number; off: boolean; mine: number; mate: number }[] = [];
    const start = Date.now();
    while (Date.now() - start < seconds * 1000) {
        const [me, self, others, off] = await Promise.all([
            player(page),
            packMember(page, id),
            packMembers(page, mates),
            breakingOff(page, id),
        ]);
        const fighting = others.filter((o) => o.mood === "engaged");
        const mate = Math.min(...fighting.map((o) => distance(o, me)));
        samples.push({ at: (Date.now() - start) / 1000, off, mine: distance(self, me), mate });
        await page.waitForTimeout(100);
    }
    return samples;
}

/** The longest unbroken run of break-off samples, in seconds. */
const longestRun = (samples: { at: number; off: boolean }[]): number => {
    let best = 0;
    let from: number | null = null;
    for (const s of samples) {
        if (s.off) {
            from ??= s.at;
            best = Math.max(best, s.at - from);
        } else from = null;
    }
    return best;
};

test.describe("Pack focus", () => {
    test(
        "#1175 a pack goes for the player's weakest minion when it is closer than the player",
        { tag: "@1175" },
        async ({ page }) => {
            // Given a sleeping pack of 3 and two of the player's minions between
            // it and the player, one at 30% health and one at full
            await enterCombatLab(page);
            await keepPlayerAlive(page);
            const pack = await spawnPack(page, { species: SKIRMISHER, size: 3, distance: 450 });
            const me = await player(page);
            const middle = centre(await packMembers(page, pack));
            const weak = await summonMinion(page, {
                at: between(me, middle, 0.5, 40),
                healthShare: 0.3,
            });
            await summonMinion(page, { at: between(me, middle, 0.5, -40), healthShare: 1 });
            // When the pack is woken
            await wakePack(page, pack, 3);
            // Then every member is fighting the weak minion
            for (const id of pack) expect(await targetOf(page, id)).toBe(weak);
        }
    );

    test(
        "#1175 a pack keeps on the player when the weak minion is further away than the player",
        { tag: "@1175" },
        async ({ page }) => {
            // Given a sleeping pack of 3, and a minion at 30% health on the far
            // side of the player from the pack
            await enterCombatLab(page);
            await keepPlayerAlive(page);
            const pack = await spawnPack(page, { species: SKIRMISHER, size: 3, distance: 300 });
            const me = await player(page);
            const middle = centre(await packMembers(page, pack));
            await summonMinion(page, { at: between(me, middle, -0.4), healthShare: 0.3 });
            // When the pack is woken
            await wakePack(page, pack, 3);
            // Then every member fights the player
            for (const id of pack) expect(await targetOf(page, id)).toBe("player");
        }
    );
});

test.describe("Break off", () => {
    test(
        "#1175 a skirmisher below 25% health backs off behind its pack, then comes back",
        { tag: "@1175" },
        async ({ page }) => {
            // Given a pack of 4 skirmishers fighting the player
            await enterCombatLab(page);
            await keepPlayerAlive(page);
            const pack = await spawnPack(page, { species: SKIRMISHER, size: 4, distance: 200 });
            await wakePack(page, pack);
            const [hurt, ...mates] = pack;
            // When one drops to 15% health
            await hitEnemy(page, hurt!, 0.8);
            const samples = await watch(page, hurt!, mates, 7);
            // Then it starts breaking off within 0.5s
            const first = samples.find((s) => s.off);
            expect(first, "it never broke off").toBeDefined();
            expect(first!.at).toBeLessThanOrEqual(0.5);
            // And breaks off for about 3s
            const run = longestRun(samples);
            expect(run).toBeGreaterThanOrEqual(2.5);
            expect(run).toBeLessThanOrEqual(4);
            // And once it has backed away (after 1s), it stays further from the
            // player than its nearest fighting packmate
            for (const s of samples.filter((s) => s.off && s.at - first!.at >= 1))
                expect(s.mine).toBeGreaterThan(s.mate);
            // And it comes back to fight: in reach of the player again by the end
            const last = samples[samples.length - 1]!;
            expect(last.off).toBe(false);
            expect((await packMember(page, hurt!)).mood).toBe("engaged");
            expect(last.mine).toBeLessThanOrEqual(80);
        }
    );

    test(
        "#1175 a support below 25% health backs off behind its pack",
        { tag: "@1175" },
        async ({ page }) => {
            // Given a pack of 4 supports fighting the player
            await enterCombatLab(page);
            await keepPlayerAlive(page);
            const pack = await spawnPack(page, { species: SUPPORT, size: 4, distance: 200 });
            await wakePack(page, pack);
            const [hurt, ...mates] = pack;
            // When one drops to 15% health
            await hitEnemy(page, hurt!, 0.8);
            const samples = await watch(page, hurt!, mates, 5);
            // Then it breaks off within 0.5s, for about 3s
            const first = samples.find((s) => s.off);
            expect(first, "it never broke off").toBeDefined();
            expect(first!.at).toBeLessThanOrEqual(0.5);
            const run = longestRun(samples);
            expect(run).toBeGreaterThanOrEqual(2.5);
            expect(run).toBeLessThanOrEqual(4);
        }
    );

    test(
        "#1175 a hurt skirmisher with no pack to hide behind keeps fighting",
        { tag: "@1175" },
        async ({ page }) => {
            // Given a lone skirmisher fighting the player
            await enterCombatLab(page);
            await keepPlayerAlive(page);
            const me = await player(page);
            const loner = await spawnLoner(page, {
                species: SKIRMISHER,
                at: { x: me.x + 150, y: me.y },
            });
            await hitEnemy(page, loner, 0.05);
            await page.waitForTimeout(2000);
            // When it drops to 15% health
            await hitEnemy(page, loner, 0.8);
            // Then it never breaks off and keeps fighting the player
            for (let i = 0; i < 20; i++) {
                expect(await breakingOff(page, loner)).toBe(false);
                await page.waitForTimeout(200);
            }
            expect((await packMember(page, loner)).mood).toBe("engaged");
        }
    );

    test("#1175 a hurt brute never breaks off", { tag: "@1175" }, async ({ page }) => {
        // Given a pack of 3 brutes fighting the player
        await enterCombatLab(page);
        await keepPlayerAlive(page);
        const pack = await spawnPack(page, { species: BRUTE, size: 3, distance: 200 });
        await wakePack(page, pack);
        // When one drops to 15% health
        await hitEnemy(page, pack[0]!, 0.8);
        // Then it never breaks off
        for (let i = 0; i < 20; i++) {
            expect(await breakingOff(page, pack[0]!)).toBe(false);
            await page.waitForTimeout(200);
        }
    });

    test("#1175 an enemy breaks off only once per fight", { tag: "@1175" }, async ({ page }) => {
        // Given a skirmisher that has broken off once and come back
        await enterCombatLab(page);
        await keepPlayerAlive(page);
        const pack = await spawnPack(page, { species: SKIRMISHER, size: 4, distance: 200 });
        await wakePack(page, pack);
        const hurt = pack[0]!;
        await hitEnemy(page, hurt, 0.7);
        await expect.poll(() => breakingOff(page, hurt), { timeout: 1000 }).toBe(true);
        await expect.poll(() => breakingOff(page, hurt), { timeout: 5000 }).toBe(false);
        // When it is hit again, still below 25% health
        await hitEnemy(page, hurt, 0.1);
        // Then it does not break off again
        for (let i = 0; i < 15; i++) {
            expect(await breakingOff(page, hurt)).toBe(false);
            await page.waitForTimeout(200);
        }
    });
});
