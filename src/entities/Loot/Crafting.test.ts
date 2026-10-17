import { describe, it, expect, vi, beforeEach } from "vitest";
import Crafting, { craftingTexture, MONSTER_PARTS_ATLAS } from "./Crafting";
import { MONSTER_PART_TYPES } from "@/types/game";
import store from "@store";
import { loadGame } from "@store/gameReducer";

vi.mock("@services/sfx", () => ({ playSfx: vi.fn(() => true) }));

// Crafting-component lifecycle: the activate timer and the player collider
// outlive a plain destroy, so cleanup() (wired to DESTROY) releases both.
// Constructor-free fake on the real prototype, per the lifecycle-test convention.

interface CraftingUnderTest {
    activateTimer?: { remove: ReturnType<typeof vi.fn> };
    collider?: object;
    scene: { physics: { world: { removeCollider: ReturnType<typeof vi.fn> } } };
    cleanup(): void;
}

function makeCrafting(): CraftingUnderTest {
    const crafting = Object.create(Crafting.prototype) as CraftingUnderTest;
    crafting.scene = { physics: { world: { removeCollider: vi.fn() } } };
    return crafting;
}

describe("Crafting.cleanup", () => {
    it("removes the activate timer and the collider", () => {
        const crafting = makeCrafting();
        const timer = { remove: vi.fn() };
        const collider = { id: "collider" };
        crafting.activateTimer = timer;
        crafting.collider = collider;

        crafting.cleanup();

        expect(timer.remove).toHaveBeenCalledTimes(1);
        expect(crafting.scene.physics.world.removeCollider).toHaveBeenCalledWith(collider);
    });

    it("is idempotent: a repeat call releases nothing twice", () => {
        const crafting = makeCrafting();
        const timer = { remove: vi.fn() };
        crafting.activateTimer = timer;
        crafting.collider = { id: "collider" };

        crafting.cleanup();
        crafting.cleanup();

        expect(timer.remove).toHaveBeenCalledTimes(1);
        expect(crafting.scene.physics.world.removeCollider).toHaveBeenCalledTimes(1);
    });

    it("does not throw when the collider was never created", () => {
        const crafting = makeCrafting();
        crafting.activateTimer = { remove: vi.fn() };

        expect(() => crafting.cleanup()).not.toThrow();
        expect(crafting.scene.physics.world.removeCollider).not.toHaveBeenCalled();
    });
});

describe("craftingTexture (#630)", () => {
    it("draws monster parts from their own atlas and base parts from crafting", () => {
        for (const type of MONSTER_PART_TYPES) {
            expect(craftingTexture(type)).toBe(MONSTER_PARTS_ATLAS);
        }
        for (const type of ["scrap", "cloth", "ichor", "bone"]) {
            expect(craftingTexture(type)).toBe("crafting");
        }
    });
});

// Bestiary (#636): picking a drop up reveals it under the bestiary entry it came from.
describe("Crafting.collect bestiary reveal", () => {
    const collect = (source?: { entry: string; drop: string }) => {
        const crafting = Object.create(Crafting.prototype) as Crafting;
        Object.assign(crafting, {
            name: "spore-cap",
            source,
            y: 0,
            scene: { tweens: { add: vi.fn() } },
        });
        crafting.collect();
    };

    beforeEach(() => store.dispatch(loadGame({})));

    it("records the drop against its entry", () => {
        collect({ entry: "fungant", drop: "spore-cap" });
        expect(store.getState().game.bestiary.fungant?.seenDrops).toEqual(["spore-cap"]);
    });

    it("records nothing for a drop with no source", () => {
        collect();
        expect(store.getState().game.bestiary).toEqual({});
    });
});
