import { describe, it, expect, vi, beforeEach } from "vitest";
import Scroll from "./Scroll";
import { loadGame } from "@store/gameReducer";
import store from "@store";
import { playSfx } from "@services/sfx";
import type { SpellLevel, SpellType } from "@/types/game";

// Spell scroll world drop (#385). Constructor-free fake on the real prototype,
// per the lifecycle-test convention.
vi.mock("@services/sfx", () => ({ playSfx: vi.fn(() => true) }));

interface ScrollUnderTest {
    spell: SpellType;
    level: SpellLevel;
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

function makeScroll(spell: SpellType = "Fireball", level: SpellLevel = 1): ScrollUnderTest {
    const scroll = Object.create(Scroll.prototype) as ScrollUnderTest;
    scroll.spell = spell;
    scroll.level = level;
    scroll.scene = {
        physics: { world: { removeCollider: vi.fn() } },
        tweens: { add: vi.fn() },
    };
    return scroll;
}

describe("Scroll", () => {
    it("adds one unread scroll of its spell and level on collect, with the pickup sound", () => {
        const before = store.getState().game.scrolls.Whirlwind?.[1] ?? 0;

        makeScroll("Whirlwind", 1).collect();

        expect(store.getState().game.scrolls.Whirlwind?.[1]).toBe(before + 1);
        expect(playSfx).toHaveBeenCalledWith("coin");
    });

    it("destroys itself once the collect tween ends", () => {
        const scroll = makeScroll();
        scroll.destroy = vi.fn();

        scroll.collect();
        const [tween] = scroll.scene.tweens.add.mock.calls[0]!;
        expect(tween.targets).toBe(scroll);
        expect(scroll.destroy).not.toHaveBeenCalled();
        tween.onComplete();

        expect(scroll.destroy).toHaveBeenCalledTimes(1);
    });

    it("cleanup removes the activate timer and the collider", () => {
        const scroll = makeScroll();
        const timer = { remove: vi.fn() };
        const collider = { id: "collider" };
        scroll.activateTimer = timer;
        scroll.collider = collider;

        scroll.cleanup();

        expect(timer.remove).toHaveBeenCalledTimes(1);
        expect(scroll.scene.physics.world.removeCollider).toHaveBeenCalledWith(collider);
    });

    it("cleanup is idempotent: a repeat call releases nothing twice", () => {
        const scroll = makeScroll();
        const timer = { remove: vi.fn() };
        scroll.activateTimer = timer;
        scroll.collider = { id: "collider" };

        scroll.cleanup();
        scroll.cleanup();

        expect(timer.remove).toHaveBeenCalledTimes(1);
        expect(scroll.scene.physics.world.removeCollider).toHaveBeenCalledTimes(1);
    });

    it("cleanup does not throw when the collider was never created", () => {
        const scroll = makeScroll();
        scroll.activateTimer = { remove: vi.fn() };

        expect(() => scroll.cleanup()).not.toThrow();
        expect(scroll.scene.physics.world.removeCollider).not.toHaveBeenCalled();
    });
});

// Bestiary (#636): picking a drop up reveals it under the bestiary entry it came from.
describe("Scroll.collect bestiary reveal", () => {
    const collect = (source?: { entry: string; drop: string }) => {
        const loot = Object.create(Scroll.prototype) as Scroll;
        Object.assign(loot, {
            ...{ spell: "Fireball", level: 1 },
            source,
            y: 0,
            scene: { tweens: { add: vi.fn() } },
        });
        loot.collect();
    };

    beforeEach(() => store.dispatch(loadGame({})));

    it("records the drop against its entry", () => {
        collect({ entry: "fungant", drop: "scroll" });
        expect(store.getState().game.bestiary["fungant"]?.seenDrops).toEqual(["scroll"]);
    });

    it("records nothing for a drop with no source", () => {
        collect();
        expect(store.getState().game.bestiary).toEqual({});
    });
});
