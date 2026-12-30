// @vitest-environment node
import { describe, it, expect, vi } from "vitest";
import enemyTypes from "@config/enemies";
import { difficultyLevel } from "@helpers/difficulty";
import type { WalkabilityGrid } from "@helpers/walkability";
import { BIOME_IDS, BIOMES } from "@/scenes/biomes/biomes";
import type { EnemyConfig } from "@/types/game";

vi.mock("@entities/Loot/dropLoot", async () => {
    // rollLoot is pure; the rest of the module builds Phaser loot.
    const rollLoot = (table: { name: string; rate: number }[], random: () => number) =>
        table.flatMap((item) => {
            const whole = Math.floor(item.rate / 100);
            const chance = (item.rate % 100) / 100 > random() ? 1 : 0;
            return Array<string>(whole + chance).fill(item.name);
        });
    return { rollLoot };
});

const { BOSS_LEVEL, bossDifficulty, bossPhase, findArena, openGroundShare, rollBossLoot } =
    await import("./biomeBoss");

// A width × height grid, spawnable except where `blocked` says.
function grid(width: number, height: number, blocked: (x: number, y: number) => boolean) {
    const spawnable = new Uint8Array(width * height);
    for (let y = 0; y < height; y++)
        for (let x = 0; x < width; x++) spawnable[y * width + x] = blocked(x, y) ? 0 : 1;
    return { width, height, tileWidth: 32, tileHeight: 32, spawnable } as WalkabilityGrid;
}

describe("biome bosses (#1156)", () => {
    it("fights in three phases: above 66%, above 33%, then the rest", () => {
        expect(bossPhase(1)).toBe(1);
        expect(bossPhase(0.8)).toBe(1);
        expect(bossPhase(0.5)).toBe(2);
        expect(bossPhase(0.34)).toBe(2);
        expect(bossPhase(0.2)).toBe(3);
        expect(bossPhase(0)).toBe(3);
    });

    it.each(BIOME_IDS)("shows the %s boss at its band's end level", (biome) => {
        expect(difficultyLevel(bossDifficulty(BOSS_LEVEL[biome]))).toBe(BOSS_LEVEL[biome]);
    });

    it("bands the boss levels 20, 35 and 50", () => {
        expect(BOSS_LEVEL).toEqual({ forest: 20, desert: 35, tundra: 50 });
    });

    it("puts the arena at the farthest tile with open ground all round", () => {
        // A 100×20 map, start at the left; trees fill the far right band
        // except a thin strip, so the very farthest tiles are too cramped and
        // the arena sits just short of them.
        const g = grid(100, 20, (x, y) => x >= 96 && y !== 10);
        const arena = findArena(g, { x: 16, y: 10 * 32 + 16 }, 3)!;
        const tile = { x: Math.floor(arena.x / 32), y: Math.floor(arena.y / 32) };
        expect(tile.x).toBe(92);
        // Its 7×7 square is all open.
        for (let dy = -3; dy <= 3; dy++)
            for (let dx = -3; dx <= 3; dx++)
                expect(g.spawnable[(tile.y + dy) * 100 + tile.x + dx]).toBe(1);
    });

    it("settles for less room rather than an arena near the start", () => {
        // Open only near the start; the far half is a 1-tile-wide corridor.
        const g = grid(60, 21, (x, y) => x >= 20 && y !== 10);
        const arena = findArena(g, { x: 16, y: 10 * 32 + 16 }, 7)!;
        expect(Math.floor(arena.x / 32)).toBe(59);
    });

    it("settles for less room on a map with none to spare, and null with no ground", () => {
        expect(
            findArena(
                grid(3, 3, () => false),
                { x: 0, y: 0 },
                7
            )
        ).not.toBeNull();
        expect(
            findArena(
                grid(3, 3, () => true),
                { x: 0, y: 0 },
                7
            )
        ).toBeNull();
    });

    it.each(BIOME_IDS)(
        "drops the %s boss's miniboss table three times, with a scroll, passive and schematic",
        (biome) => {
            const drops = rollBossLoot(BIOMES[biome].boss, () => 0.99);
            for (const name of ["scroll", "passive", "schematic"]) expect(drops).toContain(name);
            expect(drops.length).toBeGreaterThanOrEqual(10);
        }
    );
});

describe("arena open ground (#1157)", () => {
    const centre = { x: 10.5 * 32, y: 10.5 * 32 };

    it("is 1 when every tile inside the radius is open", () => {
        const g = grid(21, 21, (x, y) => x === 0 && y === 0);
        expect(openGroundShare(g, centre, 9 * 32)).toBe(1);
    });

    it("counts a blocked tile inside the radius against the floor", () => {
        const g = grid(21, 21, (x, y) => x === 10 && y === 10);
        const share = openGroundShare(g, centre, 9 * 32);
        expect(share).toBeLessThan(1);
        expect(share).toBeGreaterThan(0.99);
    });

    it("ignores tiles just outside the radius", () => {
        // Tile 10,0's centre is 10 tiles from the centre: outside a 9-tile ring.
        const g = grid(21, 21, (x, y) => x === 10 && y === 0);
        expect(openGroundShare(g, centre, 9 * 32)).toBe(1);
    });

    it("is 0 off the map", () => {
        const g = grid(5, 5, () => false);
        expect(openGroundShare(g, { x: -1000, y: -1000 }, 32)).toBe(0);
    });
});
