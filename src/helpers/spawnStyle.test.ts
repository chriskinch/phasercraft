import { describe, it, expect, vi } from "vitest";
import { Events, GameObjects, Scenes } from "phaser";
import { dropIn } from "./spawnStyle";

// dropIn registers an "update" listener on the scene's emitter until the item
// settles. A Snare Trap laid just before leaving a biome (travel / game over)
// is destroyed mid-bounce; the listener used to survive on the reused scene
// emitter and read the destroyed item's body on the next visit, throwing out
// of Systems.step and freezing the game loop.

interface FakeBody {
    touching: { down: boolean };
    wasTouching: { down: boolean };
    immovable: boolean;
    setFriction: ReturnType<typeof vi.fn>;
    setDrag: ReturnType<typeof vi.fn>;
    setGravityY: ReturnType<typeof vi.fn>;
    setBounce: ReturnType<typeof vi.fn>;
    setVelocity: ReturnType<typeof vi.fn>;
}

function makeBody(): FakeBody {
    const body = {
        touching: { down: false },
        wasTouching: { down: false },
        immovable: false,
    } as FakeBody;
    body.setFriction = vi.fn(() => body);
    body.setDrag = vi.fn(() => body);
    body.setGravityY = vi.fn(() => body);
    body.setBounce = vi.fn(() => body);
    body.setVelocity = vi.fn(() => body);
    return body;
}

// `destroyOnUpdate` destroys the item from an "update" listener registered
// before dropIn's, like the scene clock firing the trap's lifespan timer.
function setup({ destroyOnUpdate = false } = {}) {
    const sceneEvents = new Events.EventEmitter();
    const spawnStop = { destroy: vi.fn() };
    const collider = {};
    const removeCollider = vi.fn();
    const item = new Events.EventEmitter() as Events.EventEmitter & {
        scene?: object;
        body?: FakeBody;
        x: number;
        y: number;
        spawned?: boolean;
    };
    item.x = 0;
    item.y = 0;
    item.body = makeBody();
    item.scene = {
        events: sceneEvents,
        physics: {
            add: { staticImage: vi.fn(() => spawnStop), collider: vi.fn(() => collider) },
            world: { removeCollider },
        },
    };
    // Mirrors GameObject.destroy(): emit DESTROY, then clear scene and body.
    const destroy = () => {
        item.emit(GameObjects.Events.DESTROY, item, false);
        item.removeAllListeners();
        item.scene = undefined;
        item.body = undefined;
    };
    if (destroyOnUpdate) sceneEvents.once("update", destroy);
    dropIn("trap", item as unknown as Parameters<typeof dropIn>[1], 20, {});
    return { sceneEvents, spawnStop, collider, removeCollider, item, destroy };
}

describe("dropIn", () => {
    it("settles: marks spawned, emits <name>:spawned and stops listening", () => {
        const { sceneEvents, spawnStop, collider, removeCollider, item } = setup();
        const onSpawned = vi.fn();
        item.on("trap:spawned", onSpawned);

        item.body!.touching.down = true;
        item.body!.wasTouching.down = true;
        sceneEvents.emit("update");

        expect(item.spawned).toBe(true);
        expect(onSpawned).toHaveBeenCalledTimes(1);
        expect(spawnStop.destroy).toHaveBeenCalled();
        expect(removeCollider).toHaveBeenCalledWith(collider);
        expect(sceneEvents.listenerCount("update")).toBe(0);
    });

    it("emits <name>:landed once, on first ground contact, before settling", () => {
        const { sceneEvents, item } = setup();
        const onLanded = vi.fn();
        const onSpawned = vi.fn();
        item.on("trap:landed", onLanded);
        item.on("trap:spawned", onSpawned);

        sceneEvents.emit("update");
        expect(onLanded).not.toHaveBeenCalled();

        // First bounce: touching this step only.
        item.body!.touching.down = true;
        sceneEvents.emit("update");
        expect(onLanded).toHaveBeenCalledTimes(1);
        expect(onSpawned).not.toHaveBeenCalled();

        // In the air, then settled.
        item.body!.touching.down = false;
        sceneEvents.emit("update");
        item.body!.touching.down = true;
        item.body!.wasTouching.down = true;
        sceneEvents.emit("update");
        expect(onLanded).toHaveBeenCalledTimes(1);
        expect(onSpawned).toHaveBeenCalledTimes(1);
    });

    it("does not throw on the next scene update after the item is destroyed mid-drop", () => {
        const { sceneEvents, spawnStop, collider, removeCollider, destroy } = setup();

        destroy();

        expect(spawnStop.destroy).toHaveBeenCalled();
        expect(removeCollider).toHaveBeenCalledWith(collider);
        expect(() => sceneEvents.emit("update")).not.toThrow();
        expect(sceneEvents.listenerCount("update")).toBe(0);
    });

    it("does not throw when the item is destroyed earlier in the same update", () => {
        // A trap that never settles is destroyed by its lifespan timer; the
        // clock's listener runs first, and removing dropIn's listener then
        // does not stop the emit already in progress from calling it.
        const { sceneEvents } = setup({ destroyOnUpdate: true });

        expect(() => sceneEvents.emit("update")).not.toThrow();
        expect(sceneEvents.listenerCount("update")).toBe(0);
    });

    it("releases the update listener on scene SHUTDOWN", () => {
        const { sceneEvents, item, spawnStop, collider, removeCollider } = setup();

        sceneEvents.emit(Scenes.Events.SHUTDOWN);
        item.body = undefined;

        expect(spawnStop.destroy).toHaveBeenCalled();
        expect(removeCollider).toHaveBeenCalledWith(collider);
        expect(() => sceneEvents.emit("update")).not.toThrow();
        expect(sceneEvents.listenerCount("update")).toBe(0);
    });
});
