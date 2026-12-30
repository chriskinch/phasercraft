import { describe, expect, it, vi } from "vitest";

vi.mock("@store", () => ({ default: { getState: () => ({}), dispatch: vi.fn() } }));

import { MIXED, moodOf, packSpecies } from "./packLab";
import type Enemy from "@entities/Enemy/Enemy";
import type { EnemyType } from "@/types/game";

// Combat lab Spawn pack helpers (#1175).

describe("packSpecies", () => {
    it("fills a species pack with that species", () => {
        expect(packSpecies("skeleton", 3, [])).toEqual(["skeleton", "skeleton", "skeleton"]);
    });

    it("mixes at least 2 species from the biome's pool", () => {
        const pool = ["imp", "gnome", "boar"] as EnemyType[];
        const picks = packSpecies(MIXED, 6, pool, () => 0);
        expect(picks).toHaveLength(6);
        expect(new Set(picks).size).toBeGreaterThanOrEqual(2);
        for (const id of picks) expect(pool).toContain(id);
    });
});

describe("moodOf", () => {
    const enemy = (engaged: boolean, leashing: boolean) =>
        ({ isEngaged: () => engaged, isLeashing: () => leashing }) as unknown as Enemy;

    it("reads idle, engaged and leashing", () => {
        expect(moodOf(enemy(false, false))).toBe("idle");
        expect(moodOf(enemy(true, false))).toBe("engaged");
        expect(moodOf(enemy(false, true))).toBe("leashing");
    });
});
