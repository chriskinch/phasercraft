import { describe, it, expect, vi, beforeEach } from "vitest";
import Special, { specialTextureKey } from "./Special";
import { loadGame } from "@store/gameReducer";
import store from "@store";
import { playSfx } from "@services/sfx";
import { SPECIAL_DROP_POOL, SPECIAL_ITEMS } from "@/types/game";

// Special item world drop (Blacksmith Step 4d). Constructor-free fake on the
// real prototype, per the lifecycle-test convention.
vi.mock("@services/sfx", () => ({ playSfx: vi.fn(() => true) }));

interface SpecialUnderTest {
    specialId: string;
    activateTimer?: { remove: ReturnType<typeof vi.fn> };
    collider?: object;
    scene: {
        physics: { world: { removeCollider: ReturnType<typeof vi.fn> } };
        tweens: { add: ReturnType<typeof vi.fn> };
    };
    cleanup(): void;
    collect(): void;
}

function makeSpecial(id = "void-pearl"): SpecialUnderTest {
    const special = Object.create(Special.prototype) as SpecialUnderTest;
    special.specialId = id;
    special.scene = {
        physics: { world: { removeCollider: vi.fn() } },
        tweens: { add: vi.fn() },
    };
    return special;
}

describe("SPECIAL_DROP_POOL", () => {
    // The random `special` drop samples this pool, so the Soul Prism (its own
    // miniboss-only entry) never shifts the existing specials' odds.
    it("is every special except the Soul Prism", () => {
        expect(SPECIAL_DROP_POOL.map((s) => s.id)).not.toContain("soul-prism");
        expect(SPECIAL_DROP_POOL).toEqual(SPECIAL_ITEMS.filter((s) => s.id !== "soul-prism"));
        expect(SPECIAL_DROP_POOL.map((s) => s.id).sort()).toEqual([
            "elder-spore",
            "ember-core",
            "frost-shard",
            "infernal-brand",
            "lich-phylactery",
            "troll-heart",
            "void-pearl",
        ]);
    });
});

describe("Special", () => {
    it("keys its texture by the special's id", () => {
        expect(specialTextureKey("void-pearl")).toBe("special-void-pearl");
    });

    it("adds one of its special to the save on collect, with the pickup sound", () => {
        const before = store.getState().game.specials["ember-core"] ?? 0;

        makeSpecial("ember-core").collect();

        expect(store.getState().game.specials["ember-core"]).toBe(before + 1);
        expect(playSfx).toHaveBeenCalledWith("coin");
    });

    it("cleanup removes the activate timer and the collider", () => {
        const special = makeSpecial();
        const timer = { remove: vi.fn() };
        const collider = { id: "collider" };
        special.activateTimer = timer;
        special.collider = collider;

        special.cleanup();

        expect(timer.remove).toHaveBeenCalledTimes(1);
        expect(special.scene.physics.world.removeCollider).toHaveBeenCalledWith(collider);
    });

    it("cleanup does not throw when the collider was never created", () => {
        const special = makeSpecial();
        special.activateTimer = { remove: vi.fn() };

        expect(() => special.cleanup()).not.toThrow();
        expect(special.scene.physics.world.removeCollider).not.toHaveBeenCalled();
    });
});

// Bestiary (#636): picking a drop up reveals it under the bestiary entry it came from.
describe("Special.collect bestiary reveal", () => {
    const collect = (source?: { entry: string; drop: string }) => {
        const loot = Object.create(Special.prototype) as Special;
        Object.assign(loot, {
            ...{ specialId: "elder-spore" },
            source,
            y: 0,
            scene: { tweens: { add: vi.fn() } },
        });
        loot.collect();
    };

    beforeEach(() => store.dispatch(loadGame({})));

    it("records the drop against its entry", () => {
        collect({ entry: "fungiant", drop: "elder-spore" });
        expect(store.getState().game.bestiary["fungiant"]?.seenDrops).toEqual(["elder-spore"]);
    });

    it("records nothing for a drop with no source", () => {
        collect();
        expect(store.getState().game.bestiary).toEqual({});
    });
});
