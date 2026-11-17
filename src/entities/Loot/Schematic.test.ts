import { describe, it, expect, vi } from "vitest";
import Schematic, { dropSchematic, schematicTextureKey } from "./Schematic";
import Gem, { GEM_BASE_VALUE } from "./Gem";
import store from "@store";
import { playSfx } from "@services/sfx";
import { learnRecipe, loadGame } from "@store/gameReducer";
import { RECIPES } from "@/types/game";

// Blacksmith schematic world drop (Step 4b). Constructor-free fake on the real
// prototype, per the lifecycle-test convention.
vi.mock("@services/sfx", () => ({ playSfx: vi.fn(() => true) }));
vi.mock("./Gem", async (importOriginal) => ({
    ...(await importOriginal<typeof import("./Gem")>()),
    default: vi.fn(),
}));

interface SchematicUnderTest {
    recipeId: string;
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

function makeSchematic(recipeId = "frostfang-blade", coin_multiplier?: number): SchematicUnderTest {
    const schematic = Object.create(Schematic.prototype) as SchematicUnderTest;
    schematic.recipeId = recipeId;
    schematic.coin_multiplier = coin_multiplier;
    schematic.scene = {
        physics: { world: { removeCollider: vi.fn() } },
        tweens: { add: vi.fn() },
    };
    return schematic;
}

describe("Schematic", () => {
    it("draws the book coloured by its recipe's quality", () => {
        expect(schematicTextureKey("fine")).toBe("schematic-fine");
        expect(schematicTextureKey("epic")).toBe("schematic-epic");
    });

    it("goes into the inventory on collect, unlearnt, with the pickup sound", () => {
        expect(store.getState().game.recipes).not.toContain("frostfang-blade");

        makeSchematic("frostfang-blade").collect();

        expect(store.getState().game.recipes).not.toContain("frostfang-blade");
        expect(store.getState().game.schematics).toEqual({ "frostfang-blade": 1 });
        expect(playSfx).toHaveBeenCalledWith("coin");
    });

    it("pays a gem's worth of coins if its recipe was learnt since it dropped", () => {
        store.dispatch(learnRecipe("frostfang-blade"));
        const recipes = store.getState().game.recipes;
        const coins = store.getState().game.coins;

        makeSchematic("frostfang-blade", 3).collect();

        expect(store.getState().game.recipes).toEqual(recipes);
        expect(store.getState().game.coins).toBe(coins + GEM_BASE_VALUE * 3);
    });

    it("drops a gem instead once every recipe is known", () => {
        RECIPES.forEach((r) => store.dispatch(learnRecipe(r.id)));
        const config = { scene: {} as never, x: 1, y: 2, coin_multiplier: 2 };

        dropSchematic({ ...config, tier: 4 });

        expect(vi.mocked(Gem)).toHaveBeenCalledWith(config);
    });

    it("drops its gem stand-in without the schematic's bestiary source (#636)", () => {
        RECIPES.forEach((r) => store.dispatch(learnRecipe(r.id)));
        const config = { scene: {} as never, x: 1, y: 2, coin_multiplier: 2 };

        dropSchematic({ ...config, tier: 4, source: { entry: "orc", drop: "schematic" } });

        expect(vi.mocked(Gem)).toHaveBeenLastCalledWith(config);
    });

    it("destroys itself once the collect tween ends", () => {
        const schematic = makeSchematic();
        schematic.destroy = vi.fn();

        schematic.collect();
        const [tween] = schematic.scene.tweens.add.mock.calls[0]!;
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

// Bestiary (#636): picking a schematic up reveals it under its dropper's entry.
describe("Schematic.collect bestiary reveal", () => {
    it("records the drop against its entry", () => {
        store.dispatch(loadGame({}));
        const schematic = makeSchematic() as SchematicUnderTest & {
            source?: { entry: string; drop: string };
        };
        schematic.source = { entry: "miniboss:orc", drop: "schematic" };

        schematic.collect();

        expect(store.getState().game.bestiary["miniboss:orc"]?.seenDrops).toEqual(["schematic"]);
    });
});
