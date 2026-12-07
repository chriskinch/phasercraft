import { describe, it, expect, vi, beforeEach } from "vitest";
import SealedScroll, { sealedDropTexture } from "./SealedScroll";
import { SEAL_SCHOOLS, sealedDropImage } from "@helpers/sealedScrollSprites";
import { loadGame, selectCharacter } from "@store/gameReducer";
import store from "@store";
import { playSfx } from "@services/sfx";
import { SEAL_PITY_THRESHOLD } from "@/lib/sealedScrolls";
import type { SchoolType } from "@/config/classes";

// Sealed scroll world drop (#1061). Constructor-free fake on the real prototype,
// per the lifecycle-test convention.
vi.mock("@services/sfx", () => ({ playSfx: vi.fn(() => true) }));

interface SealedScrollUnderTest {
    school: SchoolType;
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

function makeSeal(
    school: SchoolType = "fire",
    source?: { entry: string; drop: string }
): SealedScrollUnderTest {
    const seal = Object.create(SealedScroll.prototype) as SealedScrollUnderTest;
    Object.assign(seal, { school, source, y: 0 });
    seal.scene = {
        physics: { world: { removeCollider: vi.fn() } },
        tweens: { add: vi.fn() },
    };
    return seal;
}

beforeEach(() => {
    store.dispatch(loadGame({}));
    store.dispatch(selectCharacter("Warrior"));
});

describe("SealedScroll", () => {
    it("texture keys match the sprite files", () => {
        for (const school of SEAL_SCHOOLS) {
            expect(`${sealedDropTexture(school)}.png`).toBe(sealedDropImage(school));
        }
    });

    it("adds one seal of its school on collect, with the pickup sound", () => {
        makeSeal("dark").collect();
        makeSeal("dark").collect();
        expect(store.getState().game.sealedScrolls).toEqual({ dark: 2 });
        expect(playSfx).toHaveBeenCalledWith("coin");
    });

    it("advances the seal pity on collect", () => {
        makeSeal("dark").collect();
        expect(store.getState().game.sealPity).toBe(1);
        makeSeal("fire").collect();
        expect(store.getState().game.sealPity).toBe(0);
    });

    it("destroys itself once the collect tween ends", () => {
        const seal = makeSeal();
        seal.destroy = vi.fn();

        seal.collect();
        const [tween] = seal.scene.tweens.add.mock.calls[0]!;
        expect(tween.targets).toBe(seal);
        expect(seal.destroy).not.toHaveBeenCalled();
        tween.onComplete();

        expect(seal.destroy).toHaveBeenCalledTimes(1);
    });

    it("cleanup is idempotent and releases the timer and collider once", () => {
        const seal = makeSeal();
        const timer = { remove: vi.fn() };
        seal.activateTimer = timer;
        seal.collider = { id: "collider" };

        seal.cleanup();
        seal.cleanup();

        expect(timer.remove).toHaveBeenCalledTimes(1);
        expect(seal.scene.physics.world.removeCollider).toHaveBeenCalledTimes(1);
    });

    it("records the loot row and its school against the entry it dropped from", () => {
        makeSeal("frost", { entry: "skeleton", drop: "scroll" }).collect();
        expect(store.getState().game.bestiary["skeleton"]?.seenDrops).toEqual([
            "scroll",
            "sealed:frost",
        ]);
    });

    it("records nothing for a seal with no source", () => {
        makeSeal().collect();
        expect(store.getState().game.bestiary).toEqual({});
    });
});

describe("SealedScroll.roll", () => {
    it("rolls one of the species' schools outside the wild roll", () => {
        vi.spyOn(Math, "random").mockReturnValue(0.5);
        expect(SealedScroll.roll({ species: "skeleton" })).toBe("frost");
        vi.restoreAllMocks();
    });

    it("gives a boss one of the player's schools", () => {
        for (let i = 0; i < 50; i++) {
            expect(["arcane", "fire"]).toContain(
                SealedScroll.roll({ species: "skeleton", boss: true })
            );
        }
    });

    it("reads the saved pity", () => {
        store.dispatch(loadGame({ ...store.getState().game, sealPity: SEAL_PITY_THRESHOLD }));
        for (let i = 0; i < 50; i++) {
            expect(["arcane", "fire"]).toContain(SealedScroll.roll({ species: "skeleton" }));
        }
    });
});
