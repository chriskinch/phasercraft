import { describe, expect, it, vi } from "vitest";
import { createRolesLab, type RolesLabScene } from "./rolesLab";

const sceneWith = (loop: { smoothStep: boolean }) => {
    const hero = { x: 0, y: 0 };
    const enemy = { target: null, setChasing: vi.fn() };
    return {
        game: { loop },
        events: { on: vi.fn(), off: vi.fn(), once: vi.fn() },
        player: hero,
        spawnEnemy: vi.fn(() => enemy),
    } as unknown as RolesLabScene;
};

describe("roles lab", () => {
    it("runs the fight on raw frame deltas once it spawns an enemy, and puts smoothing back on release", () => {
        const loop = { smoothStep: true };
        const lab = createRolesLab(sceneWith(loop), () => []);
        expect(loop.smoothStep).toBe(true);
        lab.spawnAt("ghoul", { x: 10, y: 0 });
        expect(loop.smoothStep).toBe(false);
        lab.release();
        expect(loop.smoothStep).toBe(true);
    });

    it("leaves the game loop alone when nothing is spawned", () => {
        const loop = { smoothStep: true };
        createRolesLab(sceneWith(loop), () => []).release();
        expect(loop.smoothStep).toBe(true);
    });
});
