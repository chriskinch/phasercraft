import { describe, expect, it, vi } from "vitest";
import { Events, Time } from "phaser";
import EnemyDots from "@entities/Enemy/EnemyDots";
import type { ChanneledBeamOptions, BeamTarget } from "./ChanneledBeam";
import type { SpellOptions } from "@/types/game";

const seam = vi.hoisted(() => ({
    options: undefined as ChanneledBeamOptions<BeamTarget> | undefined,
    cleanup: vi.fn(),
    interrupt: vi.fn(),
}));
vi.mock("./ChanneledBeam", () => ({
    default: class {
        constructor(options: ChanneledBeamOptions<BeamTarget>) {
            seam.options = options;
        }
        cleanup = seam.cleanup;
        interrupt = seam.interrupt;
    },
}));
vi.mock("./SearingRayVisual", () => ({
    default: class {
        cleanup() {}
    },
}));
vi.mock("./Spell", () => ({
    default: class {
        constructor(config: object) {
            Object.assign(this, config);
        }
        onPrimeCleared() {}
        cleanup() {}
    },
}));
import SearingRay from "./SearingRay";
import CastingController from "./CastingController";

function fixture(boons = 0) {
    let activeBoons = Array.from({ length: boons }, () => ({}));
    const player = { boons: { getChildren: () => activeBoons } };
    const scene = { enemies: { getChildren: () => [] }, events: { emit: vi.fn() } };
    const spell = new SearingRay({ player, scene } as unknown as SpellOptions);
    spell.setValue = vi.fn(() => ({ amount: 50, crit: false }));
    spell.setCooldown = vi.fn();
    const enemy = {
        alive: true,
        body: { center: { x: 50, y: 0 } },
        banes: { refreshDots: vi.fn() },
        hit: vi.fn(),
    };
    const cast = () => {
        spell.onPrimeCleared();
        spell.effect(enemy as unknown as Parameters<SearingRay["effect"]>[0]);
    };
    return {
        spell,
        scene,
        enemy,
        cast,
        changeBoons: () => {
            activeBoons = [];
        },
    };
}

describe("Searing Ray", () => {
    it.each([true, false])(
        "primes instead of auto-casting, with a selected enemy: %s",
        (selected) => {
            const f = fixture();
            const enemy = Object.assign(f.enemy, { x: 60, y: 0 });
            Object.assign(f.scene.events, { off: vi.fn() });
            Object.assign(f.scene, {
                selected: selected ? enemy : null,
                enemies: { getChildren: () => [enemy] },
                time: { delayedCall: vi.fn(() => ({ remove: vi.fn() })) },
            });
            const player = { x: 0, y: 0, alive: true, idle: vi.fn() };
            const controller = Object.create(CastingController.prototype) as CastingController;
            Object.assign(controller, {
                scene: f.scene,
                player,
                primed: null,
                pending: null,
                casting: null,
            });
            f.spell.checkReady = vi.fn(() => true);
            f.spell.castSpell = vi.fn();
            f.spell.onPrimed = vi.fn();
            controller.request(f.spell);
            expect(controller.getState()).toBe("primed");
            expect(f.spell.castSpell).not.toHaveBeenCalled();
            expect(player.idle).not.toHaveBeenCalled();
            controller.onEnemyTap(enemy);
            expect(f.spell.castSpell).toHaveBeenCalledExactlyOnceWith(enemy);
            expect(controller.getState()).toBe("casting");
            controller.cleanup();
        }
    );

    it.each([
        [0, 3],
        [1, 3.5],
        [2, 4],
        [5, 4],
    ])("snapshots %s boons with a capped duration", (boons, duration) => {
        const f = fixture(boons);
        f.cast();
        expect(f.spell.channelDuration).toBe(duration);
        expect(seam.options?.duration).toBe(duration);
        f.changeBoons();
        expect(seam.options?.duration).toBe(duration);
    });

    it("refreshes all DoT kinds/sources and applies a sourced magic hit to each touched target", () => {
        const f = fixture();
        f.cast();
        seam.options?.onTouch(f.enemy as unknown as BeamTarget);
        expect(f.enemy.banes.refreshDots).toHaveBeenCalledExactlyOnceWith();
        expect(f.enemy.hit).toHaveBeenCalledWith(
            expect.objectContaining({ power: 50, crit: false, type: "magic" })
        );
        expect(seam.options?.aim()).toEqual({ x: 50, y: 0 });
        f.enemy.body.center.x = 100;
        expect(seam.options?.aim()).toEqual({ x: 100, y: 0 });
    });

    it.each([true, false])(
        "refreshes existing DoTs without inventing absent ones: %s",
        (present) => {
            const f = fixture();
            const clock = new Time.Clock({
                sys: { events: new Events.EventEmitter(), game: { loop: { time: 0 } } },
            } as unknown as ConstructorParameters<typeof Time.Clock>[0]);
            const dots = new EnemyDots(clock, new Events.EventEmitter(), {
                alive: true,
                health: { getValue: () => 10000 },
                hit: vi.fn(),
            });
            if (present) {
                dots.apply({ kind: "burn", source: "player" });
                dots.apply({ kind: "poison", source: "enemy" });
                dots.apply({ kind: "bleed", source: "player" });
            }
            clock.preUpdate();
            clock.update(1000, 1000);
            f.enemy.banes.refreshDots.mockImplementation(() => dots.refresh());
            f.cast();
            seam.options?.onTouch(f.enemy as unknown as BeamTarget);
            expect(dots.list().map((dot) => dot.remainingMs)).toEqual(
                present ? [3000, 8000, 5000] : []
            );
            dots.clear();
        }
    );

    it("does not apply payloads until the beam reports a touch", () => {
        const f = fixture();
        f.cast();
        expect(f.enemy.hit).not.toHaveBeenCalled();
        expect(f.enemy.banes.refreshDots).not.toHaveBeenCalled();
    });

    it("starts cooldown and re-enables spells when the channel ends", () => {
        const f = fixture();
        f.cast();
        seam.options?.onEnd("complete");
        expect(f.spell.setCooldown).toHaveBeenCalledOnce();
        expect(f.scene.events.emit).toHaveBeenCalledWith("spell:enableall", f.spell);
    });

    it("delegates interruption and releases the beam idempotently without starting a cooldown on shutdown", () => {
        seam.cleanup.mockClear();
        seam.interrupt.mockClear();
        const f = fixture();
        f.cast();
        seam.cleanup.mockClear();
        f.spell.interruptChannel();
        expect(seam.interrupt).toHaveBeenCalledOnce();
        f.spell.cleanup();
        f.spell.cleanup();
        expect(seam.cleanup).toHaveBeenCalledOnce();
        expect(f.spell.setCooldown).not.toHaveBeenCalled();
    });
});
