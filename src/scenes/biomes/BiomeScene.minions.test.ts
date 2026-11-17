import { describe, it, expect, vi, beforeEach } from "vitest";
import BiomeScene from "./BiomeScene";
import type Enemy from "@entities/Enemy/Enemy";
import type { EnemyOptions } from "@/types/game";

// Split children (#628) are sized like every creature (#633): their `scale`
// multiplies the sprite only — the body, hitbox and HUD stay regular-sized.

const built: EnemyOptions[] = [];
const spawned = { setScale: vi.fn() };
vi.mock("@entities/Enemy/AssignType", () => ({
    default: vi.fn(function (_type: string, config: EnemyOptions) {
        built.push(config);
        return spawned;
    }),
}));

interface SceneUnderTest {
    enemies: { add: ReturnType<typeof vi.fn> };
    active_enemies: unknown;
    game_over: boolean;
    textures: { getFrame: () => { width: number; height: number } };
    director: { adopt: ReturnType<typeof vi.fn> };
    // Open-ground search (needs the walkability grid): always the parent here.
    minionPoint: () => { x: number; y: number };
    spawnMinion: BiomeScene["spawnMinion"];
}

function makeScene(): SceneUnderTest {
    const scene = Object.create(BiomeScene.prototype) as SceneUnderTest;
    scene.enemies = { add: vi.fn() };
    scene.active_enemies = {};
    scene.game_over = false;
    scene.textures = { getFrame: () => ({ width: 24, height: 32 }) };
    scene.director = { adopt: vi.fn() };
    scene.minionPoint = () => ({ x: 0, y: 0 });
    return scene;
}

describe("BiomeScene split children", () => {
    beforeEach(() => {
        built.length = 0;
        spawned.setScale.mockClear();
    });

    it("scales a child's sprite by the split scale, never its body", () => {
        const scene = makeScene();
        const parent = { x: 0, y: 0, difficulty: 1 } as unknown as Enemy;

        // A 3× sprite species (#633), split at 0.5.
        scene.spawnMinion("gel-slime", parent, { scale: 0.5, health_max: 50 });

        expect(built[0]!.sprite_scale).toBe(1.5);
        expect(spawned.setScale).not.toHaveBeenCalled();
        // The director gets the regular body footprint, not a scaled one.
        expect(scene.director.adopt).toHaveBeenCalledWith(spawned, { width: 24, height: 32 }, 1);
    });

    it("leaves a summoned minion at its species' sprite scale", () => {
        const scene = makeScene();
        const parent = { x: 0, y: 0, difficulty: 1 } as unknown as Enemy;

        scene.spawnMinion("fungant", parent);

        expect(built[0]!.sprite_scale).toBe(2);
        expect(spawned.setScale).not.toHaveBeenCalled();
    });
});
