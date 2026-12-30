import { test, type Page } from "@playwright/test";
import { enterCombatLab, expect, player, settle } from "./support/combat";
import { spawnEnemy, waitForTelegraph, waitForTelegraphGone } from "./support/telegraph";
import {
    afflictPlayer,
    clearFx,
    hitFx,
    playerTexts,
    statusFx,
    statusKinds,
    type Anchor,
    type StatusKind,
} from "./support/hitFx";

// #1226 (combat epic #1167): a telegraphed hit that connects reads on the
// sprite, with a white flash and a burst and no text, and every lingering
// effect shows a pixel overlay for as long as it lasts.

async function boarInReach(page: Page) {
    await enterCombatLab(page);
    const start = await page.evaluate(() => window.__combatLab!.placeInOpen(400));
    const boar = await spawnEnemy(page, "boar", 100);
    return { start, boar };
}

/** Where each effect's overlay sits on the sprite. */
const ANCHORS: Record<StatusKind, Anchor> = {
    stun: "head",
    root: "feet",
    slow: "feet",
    frozen: "body",
    burn: "body",
    poison: "body",
    bleed: "body",
    weaken: "body",
};

test.describe("Hit and status effects", () => {
    test(
        "#1226 a telegraphed hit that connects flashes and bursts on the player, with no text",
        { tag: "@1226" },
        async ({ page }) => {
            // Given a boar winding up its Charge at the player
            const { boar } = await boarInReach(page);
            await waitForTelegraph(page, boar);
            await clearFx(page);
            const before = (await player(page)).health;
            // When the zone fills and the Charge connects
            await waitForTelegraphGone(page, boar);
            await expect
                .poll(async () => (await player(page)).health, { timeout: 2_000 })
                .toBeLessThan(before);
            await settle(page, 0.3);
            // Then the player flashes and a burst plays on them
            const fx = (await hitFx(page)).filter((f) => f.target === "player");
            expect(fx.map((f) => f.kind)).toEqual(expect.arrayContaining(["flash", "burst"]));
            // And no damage number or "Stunned" text shows for it
            expect(await playerTexts(page)).toEqual([]);
        }
    );

    test(
        "#1226 a telegraphed move that misses plays no hit effect",
        { tag: "@1226" },
        async ({ page }) => {
            // Given a boar winding up its Charge at the player
            const { start, boar } = await boarInReach(page);
            await waitForTelegraph(page, boar);
            await clearFx(page);
            // When the player is well out of the zone as it fills
            await page.evaluate((p) => window.__combatLab!.movePlayerTo(p), {
                x: start.x,
                y: start.y - 300,
            });
            await waitForTelegraphGone(page, boar);
            await settle(page, 0.5);
            // Then no flash or burst plays on them
            expect((await hitFx(page)).filter((f) => f.target === "player")).toEqual([]);
        }
    );

    test(
        "#1226 a stun shows stars round the head while it lasts, then they go",
        { tag: "@1226" },
        async ({ page }) => {
            // Given a player in a fight
            await enterCombatLab(page);
            await page.evaluate(() => window.__combatLab!.placeInOpen(200));
            await clearFx(page);
            // When they are stunned for 1.5s
            await afflictPlayer(page, "stun", 1.5);
            // Then a stun overlay shows at the head, with no "Stunned" text
            await expect
                .poll(() => statusFx(page), { timeout: 1_000 })
                .toContainEqual({ kind: "stun", anchor: "head" });
            await settle(page, 0.8);
            expect(await statusKinds(page)).toContain("stun");
            expect(await playerTexts(page)).toEqual([]);
            // And it is gone once the stun ends
            await expect.poll(() => statusKinds(page), { timeout: 2_000 }).not.toContain("stun");
        }
    );

    for (const kind of Object.keys(ANCHORS) as StatusKind[]) {
        if (kind === "stun") continue;
        test(
            `#1226 ${kind} shows its own overlay at the ${ANCHORS[kind]} while it lasts`,
            { tag: "@1226" },
            async ({ page }) => {
                // Given a player in a fight
                await enterCombatLab(page);
                await page.evaluate(() => window.__combatLab!.placeInOpen(200));
                // When they get the effect for 1.5s
                await afflictPlayer(page, kind, 1.5);
                // Then its overlay shows where it belongs
                await expect
                    .poll(() => statusFx(page), { timeout: 1_000 })
                    .toContainEqual({ kind, anchor: ANCHORS[kind] });
                // And it is gone once the effect ends
                await expect.poll(() => statusKinds(page), { timeout: 2_500 }).not.toContain(kind);
            }
        );
    }

    test(
        "#1226 two effects at once show both overlays, and each goes when its own effect ends",
        { tag: "@1226" },
        async ({ page }) => {
            // Given a player in a fight
            await enterCombatLab(page);
            await page.evaluate(() => window.__combatLab!.placeInOpen(200));
            // When they are rooted for 0.8s and burning for 3s
            await afflictPlayer(page, "root", 0.8);
            await afflictPlayer(page, "burn", 3);
            // Then both overlays show
            await expect
                .poll(() => statusKinds(page), { timeout: 1_000 })
                .toEqual(expect.arrayContaining(["root", "burn"]));
            // And the root's goes when it ends while the burn's stays
            await expect.poll(() => statusKinds(page), { timeout: 2_000 }).not.toContain("root");
            expect(await statusKinds(page)).toContain("burn");
        }
    );
});
