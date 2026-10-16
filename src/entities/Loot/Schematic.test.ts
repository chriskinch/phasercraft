import { describe, it, expect, vi } from "vitest";
import Schematic, { schematicTextureKey } from "./Schematic";
import store from "@store";
import { playSfx } from "@services/sfx";
import { learnRecipe } from "@store/gameReducer";
import { GEM_BASE_VALUE } from "./Gem";
import { RECIPES } from "@/types/game";

// Blacksmith schematic world drop (Step 4b). Constructor-free fake on the real
// prototype, per the lifecycle-test convention.
vi.mock("@services/sfx", () => ({ playSfx: vi.fn(() => true) }));

interface SchematicUnderTest {
    tier: number;
    coin_multiplier?: number;
    activateTimer?: { remove: ReturnType<typeof vi.fn> };
    collider?: object;
    scene: {
        physics: { world: { removeCollider: ReturnType<typeof vi.fn> } };
        tweens: { add: ReturnType<typeof vi.fn> };
    };
    destroy(): void;
    cleanup(): void;
    collect(): void;
}

function makeSchematic(tier = 1, coin_multiplier?: number): SchematicUnderTest {
    const schematic = Object.create(Schematic.prototype) as SchematicUnderTest;
    schematic.tier = tier;
    schematic.coin_multiplier = coin_multiplier;
    schematic.scene = {
        physics: { world: { removeCollider: vi.fn() } },
        tweens: { add: vi.fn() },
    };
    return schematic;
}

describe("Schematic", () => {
    it("draws the book colour-coded to the dropper's tier, clamped to 1–6", () => {
        expect(schematicTextureKey(1)).toBe("schematic-drop-1");
        expect(schematicTextureKey(6)).toBe("schematic-drop-6");
        expect(schematicTextureKey(0)).toBe("schematic-drop-1");
        expect(schematicTextureKey(9)).toBe("schematic-drop-6");
    });

    it("teaches one unlearnt recipe on collect, with the pickup sound", () => {
        const before = store.getState().game.recipes;

        makeSchematic(3).collect();

        const after = store.getState().game.recipes;
        expect(after).toHaveLength(before.length + 1);
        expect(before).not.toContain(after[after.length - 1]);
        expect(playSfx).toHaveBeenCalledWith("coin");
    });

    it("pays a gem's worth of coins once every recipe is known", () => {
        RECIPES.forEach((r) => store.dispatch(learnRecipe(r.id)));
        const recipes = store.getState().game.recipes;
        const coins = store.getState().game.coins;

        makeSchematic(6, 3).collect();

        expect(store.getState().game.recipes).toEqual(recipes);
        expect(store.getState().game.coins).toBe(coins + GEM_BASE_VALUE * 3);
    });

    it("destroys itself once the collect tween ends", () => {
        const schematic = makeSchematic();
        schematic.destroy = vi.fn();

        schematic.collect();
        const [tween] = schematic.scene.tweens.add.mock.calls[0];
        expect(tween.targets).toBe(schematic);
        expect(schematic.destroy).not.toHaveBeenCalled();
        tween.onComplete();

        expect(schematic.destroy).toHaveBeenCalledTimes(1);
    });

    it("cleanup removes the activate timer and the collider", () => {
        const schematic = makeSchematic();
        const timer = { remove: vi.fn() };
        const collider = { id: "collider" };
        schematic.activateTimer = timer;
        schematic.collider = collider;

        schematic.cleanup();

        expect(timer.remove).toHaveBeenCalledTimes(1);
        expect(schematic.scene.physics.world.removeCollider).toHaveBeenCalledWith(collider);
    });

    it("cleanup is idempotent: a repeat call releases nothing twice", () => {
        const schematic = makeSchematic();
        const timer = { remove: vi.fn() };
        schematic.activateTimer = timer;
        schematic.collider = { id: "collider" };

        schematic.cleanup();
        schematic.cleanup();

        expect(timer.remove).toHaveBeenCalledTimes(1);
        expect(schematic.scene.physics.world.removeCollider).toHaveBeenCalledTimes(1);
    });
});
