import { test } from "@playwright/test";
import {
    areaLevel,
    creatureAt,
    defeat,
    enterForest,
    expect,
    playerStats,
    setLevel,
    speciesBase,
    type Biome,
} from "./support/retune";

// Clear player goals (epic #1150): the difficulty retune (#1153). Player level
// and enemy level mean the same thing: each biome runs across its own level
// band, a creature's strength follows its level, levels are a felt step and
// kills far below your level stop paying XP. Tuning numbers (level gains, XP
// per kill) are provisional until Chris's playtest, so specs check the rules,
// not the figures. Pacing per class is checked by the progression sim's own
// tests (npm run sim:progression).

const BANDS: [Biome, number, number][] = [
    ["forest", 1, 20],
    ["desert", 15, 35],
    ["tundra", 30, 50],
];

test.describe("Area level bands", () => {
    for (const [biome, start, end] of BANDS) {
        test(
            `#1153 the ${biome} runs from area Lv ${start} at its entrance to Lv ${end} at its far edge`,
            { tag: "@1153" },
            async ({ page }) => {
                // Given the game running
                await enterForest(page);
                // When the player looks at the area level across the biome
                const entrance = await areaLevel(page, biome, 0);
                const middle = await areaLevel(page, biome, 0.5);
                const farEdge = await areaLevel(page, biome, 1);
                // Then it starts at the band's start, ends at its end, and climbs evenly
                expect(entrance).toBe(start);
                expect(farEdge).toBe(end);
                expect(Math.abs(middle - (start + end) / 2)).toBeLessThanOrEqual(1);
            }
        );
    }

    test(
        "#1153 the biomes overlap: the desert entrance is easier than the forest's far edge",
        { tag: "@1153" },
        async ({ page }) => {
            // Given the game running
            await enterForest(page);
            // When the player compares where one biome ends and the next begins
            // Then each next biome's entrance sits below the last one's far edge
            expect(await areaLevel(page, "desert", 0)).toBeLessThan(
                await areaLevel(page, "forest", 1)
            );
            expect(await areaLevel(page, "tundra", 0)).toBeLessThan(
                await areaLevel(page, "desert", 1)
            );
        }
    );
});

test.describe("Creature strength follows level", () => {
    test(
        "#1153 the same creature at the same area level is as strong in any biome",
        { tag: "@1153" },
        async ({ page }) => {
            // Given an imp, which lives in both the forest and the desert
            await enterForest(page);
            // When one spawns at area Lv 18 in each
            const forest = await creatureAt(page, "imp", "forest", 18);
            const desert = await creatureAt(page, "imp", "desert", 18);
            // Then both have the same level, health and damage
            expect(desert).toEqual(forest);
        }
    );

    test(
        "#1153 a higher area level means a stronger creature",
        { tag: "@1153" },
        async ({ page }) => {
            // Given a boar
            await enterForest(page);
            // When it spawns at area Lv 10 and at area Lv 20
            const low = await creatureAt(page, "boar", "forest", 10);
            const high = await creatureAt(page, "boar", "forest", 20);
            // Then the Lv 20 one shows a higher level, more health and harder hits
            expect(high.level).toBeGreaterThan(low.level);
            expect(high.health).toBeGreaterThan(low.health);
            expect(high.damage).toBeGreaterThan(low.damage);
        }
    );

    test(
        "#1153 creatures' base health and damage are 10% lower than before the retune",
        { tag: "@1153" },
        async ({ page }) => {
            // Given four species' base numbers before the retune (health, damage)
            const before: [string, number, number][] = [
                ["boar", 120, 60],
                ["imp", 80, 25],
                ["satyr", 150, 120],
                ["troll", 400, 140],
            ];
            await enterForest(page);
            for (const [species, health, damage] of before) {
                // When the player checks the species now
                const now = await speciesBase(page, species);
                // Then its base health and damage are about 90% of what they were
                expect(Math.abs(now.health - health * 0.9)).toBeLessThanOrEqual(1);
                expect(Math.abs(now.damage - damage * 0.9)).toBeLessThanOrEqual(1);
            }
        }
    );
});

test.describe("Levels matter", () => {
    test(
        "#1153 every level-up is a felt step in attack, magic, defence and health",
        { tag: "@1153" },
        async ({ page }) => {
            // Given a new level 1 Warrior
            await enterForest(page);
            await setLevel(page, 1);
            const first = await playerStats(page);
            // When they reach level 2, and later level 20 from level 19
            await setLevel(page, 2);
            const second = await playerStats(page);
            await setLevel(page, 19);
            const nineteen = await playerStats(page);
            await setLevel(page, 20);
            const twenty = await playerStats(page);
            // Then every level raises all four stats
            for (const stat of ["attack_power", "magic_power", "defence", "health_max"] as const)
                expect(twenty[stat]).toBeGreaterThan(nineteen[stat]);
            // And one level adds at least 5% of a new character's attack and health
            expect(second.attack_power - first.attack_power).toBeGreaterThanOrEqual(
                first.attack_power * 0.05
            );
            expect(second.health_max - first.health_max).toBeGreaterThanOrEqual(
                first.health_max * 0.05
            );
        }
    );
});

test.describe("XP falloff", () => {
    test("#1153 a kill at or above your level pays full XP", { tag: "@1153" }, async ({ page }) => {
        // Given a level 15 player, and what a Lv 15 boar pays them
        await enterForest(page);
        await setLevel(page, 15);
        const full = await defeat(page, "boar", 15);
        expect(full).toBeGreaterThan(0);
        // When a level 10 player kills the same Lv 15 boar
        await setLevel(page, 10);
        // Then it pays them the same, with no bonus for being above them
        expect(await defeat(page, "boar", 15)).toBe(full);
    });

    test(
        "#1153 a kill 5 levels below you pays about half XP",
        { tag: "@1153" },
        async ({ page }) => {
            // Given what a Lv 15 boar pays a level 15 player
            await enterForest(page);
            await setLevel(page, 15);
            const full = await defeat(page, "boar", 15);
            // When a level 20 player kills it
            await setLevel(page, 20);
            const paid = await defeat(page, "boar", 15);
            // Then it pays about half (falling evenly to nothing at 10 below)
            expect(paid).toBeGreaterThanOrEqual(full * 0.4);
            expect(paid).toBeLessThanOrEqual(full * 0.6);
        }
    );

    test(
        "#1153 a kill 10 or more levels below you pays no XP",
        { tag: "@1153" },
        async ({ page }) => {
            // Given a level 25 player
            await enterForest(page);
            await setLevel(page, 25);
            // When they kill a Lv 15 boar, and a Lv 5 one
            // Then neither pays any XP
            expect(await defeat(page, "boar", 15)).toBe(0);
            expect(await defeat(page, "boar", 5)).toBe(0);
        }
    );

    test(
        "#1153 past level 50, the tundra's far edge still pays full XP",
        { tag: "@1153" },
        async ({ page }) => {
            // Given what a Lv 50 troll pays a level 50 player
            await enterForest(page);
            await setLevel(page, 50);
            const full = await defeat(page, "troll", 50);
            expect(full).toBeGreaterThan(0);
            // When a level 70 player kills it
            await setLevel(page, 70);
            // Then it pays them the same, so levelling past 50 never stalls
            expect(await defeat(page, "troll", 50)).toBe(full);
        }
    );
});
