import { describe, it, expect, vi, afterEach } from "vitest";
import type { Scene } from "phaser";
import CastingController, { CORPSE_PICK_RADIUS } from "./CastingController";
import type { CastableSpell } from "./CastingController";
import Corpses from "@entities/Enemy/Corpses";
import type { Corpse } from "@entities/Enemy/Corpses";
import type { DeathContext } from "@entities/Enemy/death";

// "corpse" targeting (#701): auto-pick the nearest valid corpse in range,
// else prime for a tap; a tap picks the corpse nearest it. Real prototype,
// constructor-free fakes (as CastingController.test.ts).

interface ControllerUnderTest {
    scene: ReturnType<typeof makeScene>;
    player: {
        x: number;
        y: number;
        alive: boolean;
        idle: ReturnType<typeof vi.fn>;
        moveToWorldPoint: ReturnType<typeof vi.fn>;
    };
    primed: CastableSpell | null;
    pending: { spell: CastableSpell; target: unknown } | null;
    casting: unknown;
    getState(): string;
    request(spell: CastableSpell): void;
    onGroundTap(pointer: { x: number; y: number }): boolean;
    onEnemyTap(enemy: { x: number; y: number; alive: boolean }): void;
    update(): void;
}

function makeScene() {
    return {
        events: { on: vi.fn(), off: vi.fn(), once: vi.fn(), emit: vi.fn() },
        time: { delayedCall: vi.fn(() => ({ remove: vi.fn() })) },
        cameras: { main: { getWorldPoint: vi.fn((x: number, y: number) => ({ x, y })) } },
        selected: null,
    };
}

function makeController(): ControllerUnderTest {
    const controller = Object.create(CastingController.prototype) as ControllerUnderTest;
    controller.scene = makeScene();
    controller.player = { x: 0, y: 0, alive: true, idle: vi.fn(), moveToWorldPoint: vi.fn() };
    controller.primed = null;
    controller.pending = null;
    controller.casting = null;
    return controller;
}

function makeSpell(over: Partial<CastableSpell> = {}) {
    return {
        name: "raise",
        targetKind: "corpse" as const,
        castRange: 100,
        checkReady: vi.fn(() => true),
        castSpell: vi.fn(),
        onPrimed: vi.fn(),
        onPrimeCleared: vi.fn(),
        ...over,
    };
}

const registryFor = (controller: ControllerUnderTest) =>
    Corpses.for(controller.scene as unknown as Scene);

const addCorpse = (controller: ControllerUnderTest, x: number, y: number, boss = false): Corpse =>
    registryFor(controller).add({ id: `${x},${y}`, x, y, boss } as DeathContext, vi.fn());

let made: ControllerUnderTest[] = [];
const controllerWithCorpses = () => {
    const controller = makeController();
    made.push(controller);
    return controller;
};
afterEach(() => {
    made.forEach((c) => Corpses.peek(c.scene as unknown as Scene)?.cleanup());
    made = [];
});

describe("CastingController corpse targeting (#701)", () => {
    it("auto-casts at the nearest corpse in range", () => {
        const controller = controllerWithCorpses();
        addCorpse(controller, 80, 0);
        const near = addCorpse(controller, 30, 0);
        const spell = makeSpell();

        controller.request(spell);

        expect(spell.castSpell).toHaveBeenCalledExactlyOnceWith(near);
        expect(controller.getState()).toBe("idle");
    });

    it("skips corpses the spell rejects", () => {
        const controller = controllerWithCorpses();
        addCorpse(controller, 10, 0, true);
        const plain = addCorpse(controller, 50, 0);
        const spell = makeSpell({ canTargetCorpse: (corpse) => !corpse.context.boss });

        controller.request(spell);

        expect(spell.castSpell).toHaveBeenCalledExactlyOnceWith(plain);
    });

    it("no corpse in range (or none at all): primes, casts nothing", () => {
        const controller = controllerWithCorpses();
        const spell = makeSpell();
        controller.request(spell);
        expect(controller.getState()).toBe("primed");

        const other = controllerWithCorpses();
        addCorpse(other, 500, 0);
        const spell2 = makeSpell();
        other.request(spell2);

        expect(spell.castSpell).not.toHaveBeenCalled();
        expect(spell2.castSpell).not.toHaveBeenCalled();
        expect(other.getState()).toBe("primed");
    });

    it("a primed tap near a corpse casts at it", () => {
        const controller = controllerWithCorpses();
        const spell = makeSpell({ castRange: 50 });
        controller.request(spell);
        const corpse = addCorpse(controller, 40, 0);

        expect(controller.onGroundTap({ x: 40 + CORPSE_PICK_RADIUS - 1, y: 0 })).toBe(true);

        expect(spell.castSpell).toHaveBeenCalledExactlyOnceWith(corpse);
    });

    it("a primed tap away from any corpse clears the prime without casting", () => {
        const controller = controllerWithCorpses();
        const spell = makeSpell();
        addCorpse(controller, 300, 0);
        controller.request(spell);

        expect(controller.onGroundTap({ x: 0, y: 0 })).toBe(true);

        expect(controller.getState()).toBe("idle");
        expect(spell.castSpell).not.toHaveBeenCalled();
        expect(spell.onPrimeCleared).toHaveBeenCalled();
    });

    it("a primed tap on a live enemy clears the prime", () => {
        const controller = controllerWithCorpses();
        const spell = makeSpell();
        controller.request(spell);

        controller.onEnemyTap({ x: 5, y: 5, alive: true });

        expect(controller.getState()).toBe("idle");
        expect(spell.castSpell).not.toHaveBeenCalled();
    });

    it("walks to an out-of-range tapped corpse, casting on arrival", () => {
        const controller = controllerWithCorpses();
        const spell = makeSpell({ castRange: 50 });
        controller.request(spell);
        const corpse = addCorpse(controller, 200, 0);

        controller.onGroundTap({ x: 200, y: 0 });
        expect(controller.getState()).toBe("approaching");
        controller.update();
        expect(controller.player.moveToWorldPoint).toHaveBeenCalledWith(corpse, 8);

        controller.player.x = 160;
        controller.update();
        expect(spell.castSpell).toHaveBeenCalledExactlyOnceWith(corpse);
    });

    it("drops the approach at no cost if the corpse decomposes or is consumed first", () => {
        const controller = controllerWithCorpses();
        const spell = makeSpell({ castRange: 50 });
        controller.request(spell);
        const corpse = addCorpse(controller, 200, 0);
        controller.onGroundTap({ x: 200, y: 0 });

        registryFor(controller).consume(corpse);
        controller.update();

        expect(controller.getState()).toBe("idle");
        expect(spell.castSpell).not.toHaveBeenCalled();
    });
});
