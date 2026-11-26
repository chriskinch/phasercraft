import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import PassiveScroll, { passiveDropTexture } from "./PassiveScroll";
import { CHARTER_TIERS, passiveDropImage } from "@helpers/passiveScrollSprites";
import { loadGame } from "@store/gameReducer";
import store from "@store";
import { playSfx } from "@services/sfx";
import { PASSIVE_DEFS, PASSIVE_TIERS } from "@/types/game";
import type { PassiveType } from "@/types/game";

// Passive scroll world drop (#894). Constructor-free fake on the real prototype,
// per the lifecycle-test convention.
vi.mock("@services/sfx", () => ({ playSfx: vi.fn(() => true) }));

interface PassiveScrollUnderTest {
    passive: PassiveType;
    source?: { entry: string; drop: string };
    y: number;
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

function makeScroll(passive: PassiveType = "Brawn"): PassiveScrollUnderTest {
    const scroll = Object.create(PassiveScroll.prototype) as PassiveScrollUnderTest;
    scroll.passive = passive;
    scroll.y = 0;
    scroll.scene = {
        physics: { world: { removeCollider: vi.fn() } },
        tweens: { add: vi.fn() },
    };
    return scroll;
}

describe("PassiveScroll", () => {
    beforeEach(() => store.dispatch(loadGame({})));

    it("adds one unread passive scroll on collect, with the pickup sound", () => {
        makeScroll("Vigor").collect();
        makeScroll("Vigor").collect();

        expect(store.getState().game.passiveScrolls.Vigor).toBe(2);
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

    it("has a world-drop texture per tier, keyed by its image's basename (#893)", () => {
        expect([...CHARTER_TIERS]).toEqual([...PASSIVE_TIERS]);
        for (const tier of PASSIVE_TIERS) {
            expect(`${passiveDropTexture(tier)}.png`).toBe(passiveDropImage(tier));
        }
        expect(new Set(PASSIVE_TIERS.map(passiveDropTexture)).size).toBe(PASSIVE_TIERS.length);
    });

    it("records the drop against its bestiary entry", () => {
        const scroll = makeScroll();
        scroll.source = { entry: "fungant", drop: "passive" };
        scroll.collect();
        expect(store.getState().game.bestiary["fungant"]?.seenDrops).toEqual(["passive"]);
    });

    it("records nothing for a drop with no source", () => {
        makeScroll().collect();
        expect(store.getState().game.bestiary).toEqual({});
    });

    describe("roll (legendary pity, #900)", () => {
        afterEach(() => vi.restoreAllMocks());

        it("advances the saved pity when the drop is rolled, before any pickup", () => {
            vi.spyOn(Math, "random").mockReturnValue(0);
            const passive = PassiveScroll.roll({ difficulty: 1, boss: false });

            expect(PASSIVE_DEFS[passive].tier).toBe("common");
            expect(store.getState().game.passivePity).toBe(1);
            expect(store.getState().game.passiveScrolls).toEqual({});
            PassiveScroll.roll({});
            expect(store.getState().game.passivePity).toBe(2);
        });

        it("rolls at the saved pity and resets it on a legendary", () => {
            store.dispatch(loadGame({ passivePity: 4 }));
            // The top 2/101 of the range is legendary at pity 4 (epic at pity 0).
            vi.spyOn(Math, "random").mockReturnValue(0.985);
            const passive = PassiveScroll.roll({ difficulty: 1, boss: false });

            expect(PASSIVE_DEFS[passive].tier).toBe("legendary");
            expect(store.getState().game.passivePity).toBe(0);
        });

        it("counts boss rolls too", () => {
            vi.spyOn(Math, "random").mockReturnValue(0);
            const passive = PassiveScroll.roll({ difficulty: 1, boss: true });

            expect(PASSIVE_DEFS[passive].tier).toBe("epic");
            expect(store.getState().game.passivePity).toBe(1);
        });

        it("picking up a scroll leaves the pity alone", () => {
            makeScroll("Vigor").collect();
            expect(store.getState().game.passivePity).toBe(0);
        });
    });

    it("cleanup removes the activate timer and the collider, once", () => {
        const scroll = makeScroll();
        const timer = { remove: vi.fn() };
        const collider = { id: "collider" };
        scroll.activateTimer = timer;
        scroll.collider = collider;

        scroll.cleanup();
        scroll.cleanup();

        expect(timer.remove).toHaveBeenCalledTimes(1);
        expect(scroll.scene.physics.world.removeCollider).toHaveBeenCalledTimes(1);
        expect(scroll.scene.physics.world.removeCollider).toHaveBeenCalledWith(collider);
    });

    it("cleanup does not throw when the collider was never created", () => {
        const scroll = makeScroll();
        expect(() => scroll.cleanup()).not.toThrow();
        expect(scroll.scene.physics.world.removeCollider).not.toHaveBeenCalled();
    });
});
