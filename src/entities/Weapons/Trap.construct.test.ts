import { describe, it, expect, vi } from "vitest";
import { Events } from "phaser";
import type { Scene } from "phaser";
import Trap from "./Trap";

// Sprite stubbed at the entity seam so the real Trap constructor runs against
// a fake scene. dropIn is mocked out; the test emits its "trap:landed".
vi.mock("phaser", async (importOriginal) => {
    const actual = await importOriginal<typeof import("phaser")>();
    class Sprite extends actual.Events.EventEmitter {
        scene: unknown;
        width = 24;
        height = 21;
        x: number;
        y: number;
        constructor(scene: unknown, x: number, y: number) {
            super();
            this.scene = scene;
            this.x = x;
            this.y = y;
        }
        destroy(): void {
            this.emit(actual.GameObjects.Events.DESTROY, this);
            this.removeAllListeners();
        }
    }
    return { ...actual, GameObjects: { ...actual.GameObjects, Sprite } };
});
vi.mock("@helpers/spawnStyle", () => ({ dropIn: vi.fn() }));

function makeScene() {
    const overlapHandle = { id: "overlap" };
    const scene = {
        events: new Events.EventEmitter(),
        active_enemies: { group: "active_enemies" },
        player: { name: "player" },
        add: { existing: vi.fn() },
        time: { delayedCall: vi.fn(() => ({ remove: vi.fn() })) },
        physics: {
            world: {
                enable: vi.fn((obj: { body?: unknown }) => {
                    obj.body = { setCircle: vi.fn() };
                }),
                removeCollider: vi.fn(),
            },
            add: { overlap: vi.fn(() => overlapHandle), collider: vi.fn() },
        },
    };
    return { scene, overlapHandle };
}

describe("Trap construction", () => {
    it("is not armed while falling", () => {
        const { scene } = makeScene();
        const trap = new Trap(scene as unknown as Scene, 100, 100, 10);

        expect(scene.physics.add.overlap).not.toHaveBeenCalled();
        expect(trap.enemyCollider).toBeUndefined();
    });

    it("arms an enemy overlap on first touching the ground", () => {
        const { scene, overlapHandle } = makeScene();
        const trap = new Trap(scene as unknown as Scene, 100, 100, 10);
        trap.emit("trap:landed");

        expect(scene.physics.add.overlap).toHaveBeenCalledTimes(1);
        const [group, obj, cb, , ctx] = scene.physics.add.overlap.mock.calls[0]! as unknown[];
        expect(group).toBe(scene.active_enemies);
        expect(obj).toBe(trap);
        expect(cb).toBe(Trap.prototype.collide);
        expect(ctx).toBe(trap);
        expect(trap.enemyCollider).toBe(overlapHandle);
    });

    it("adds no collider, so nothing pushes it and it never blocks the player", () => {
        const { scene } = makeScene();
        const trap = new Trap(scene as unknown as Scene, 100, 100, 10);
        trap.emit("trap:landed");
        trap.emit("trap:spawned");

        expect(scene.physics.add.collider).not.toHaveBeenCalled();
    });

    it("removes the overlap on destroy", () => {
        const { scene, overlapHandle } = makeScene();
        const trap = new Trap(scene as unknown as Scene, 100, 100, 10);
        trap.emit("trap:landed");
        trap.destroy();

        expect(scene.physics.world.removeCollider).toHaveBeenCalledWith(overlapHandle);
    });
});
