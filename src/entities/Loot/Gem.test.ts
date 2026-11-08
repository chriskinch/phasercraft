import { describe, it, expect, vi, beforeEach } from "vitest";
import Gem from "./Gem";
import store from "@store";
import { loadGame } from "@store/gameReducer";

vi.mock("@services/sfx", () => ({ playSfx: vi.fn(() => true) }));

// Regression test for the Phase 2 Gem lifecycle fix (issue #307). The gem's own
// "loot:collect" listener is removed by Phaser's destroy(), but the activate
// timer and the player collider are not — stale colliders accumulate during a
// run. cleanup() releases both. Constructor-free fake on the real prototype.

interface GemUnderTest {
    activateTimer?: { remove: ReturnType<typeof vi.fn> };
    collider?: object;
    scene: { physics: { world: { removeCollider: ReturnType<typeof vi.fn> } } };
    cleanup(): void;
}

function makeGem(): GemUnderTest {
    const gem = Object.create(Gem.prototype) as GemUnderTest;
    gem.scene = { physics: { world: { removeCollider: vi.fn() } } };
    return gem;
}

describe("Gem.cleanup", () => {
    it("removes the activate timer and the collider", () => {
        const gem = makeGem();
        const timer = { remove: vi.fn() };
        const collider = { id: "collider" };
        gem.activateTimer = timer;
        gem.collider = collider;

        gem.cleanup();

        expect(timer.remove).toHaveBeenCalledTimes(1);
        expect(gem.scene.physics.world.removeCollider).toHaveBeenCalledWith(collider);
    });

    it("does not throw when the collider was never created", () => {
        const gem = makeGem();
        gem.activateTimer = { remove: vi.fn() };

        expect(() => gem.cleanup()).not.toThrow();
        expect(gem.scene.physics.world.removeCollider).not.toHaveBeenCalled();
    });
});

// Bestiary (#636): picking a drop up reveals it under the bestiary entry it came from.
describe("Gem.collect bestiary reveal", () => {
    const collect = (source?: { entry: string; drop: string }) => {
        const loot = Object.create(Gem.prototype) as Gem;
        Object.assign(loot, { ...{ value: 5 }, source, y: 0, scene: { tweens: { add: vi.fn() } } });
        loot.collect();
    };

    beforeEach(() => store.dispatch(loadGame({})));

    it("records the drop against its entry", () => {
        collect({ entry: "baby-ghoul", drop: "gem" });
        expect(store.getState().game.bestiary["baby-ghoul"]?.seenDrops).toEqual(["gem"]);
    });

    it("records nothing for a drop with no source", () => {
        collect();
        expect(store.getState().game.bestiary).toEqual({});
    });
});
