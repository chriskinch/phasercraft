import { describe, it, expect, vi } from "vitest";
import { Events, GameObjects, Scene, Scenes, Time } from "phaser";
import Coin from "./Coin";
import Gem from "./Gem";
import Crafting from "./Crafting";
import Special from "./Special";
import Scroll from "./Scroll";
import Schematic from "./Schematic";
import { initializePickup, PICKUP_RADIUS } from "./pickup";

vi.mock("@services/sfx", () => ({ playSfx: vi.fn() }));

function makeDrop(
    Type: { prototype: Coin | Gem | Crafting | Special | Scroll | Schematic } = Coin,
    scale = 1
) {
    const events = new Events.EventEmitter();
    const clock = new Time.Clock({ sys: { events } } as unknown as Scene);
    const overlap = vi.fn(() => ({ id: "pickup" }));
    const removeCollider = vi.fn();
    const setCircle = vi.fn();
    const drop = Object.assign(Object.create(Type.prototype) as Coin, new Events.EventEmitter(), {
        scene: {
            events,
            time: clock,
            player: {},
            physics: { add: { overlap }, world: { removeCollider } },
            tweens: { add: vi.fn() },
        },
        body: { setCircle },
        width: 32,
        height: 32,
        scaleX: scale,
        value: 1,
        name: "iron",
        specialId: "ember-core",
        spell: "fireball",
        level: 1,
        recipeId: "test-recipe",
        destroy: vi.fn(() => drop.emit(GameObjects.Events.DESTROY)),
    });
    initializePickup(drop);
    drop.once("loot:collect", drop.collect, drop);
    const advance = (ms: number) => {
        clock.preUpdate();
        clock.update(clock.now + ms, ms);
    };
    return { drop, clock, events, advance, overlap, removeCollider, setCircle };
}

describe.each([Coin, Gem, Crafting, Special, Scroll, Schematic])("%s world pickup", (Type) => {
    it("allows the initial drop animation, then collects by proximity", () => {
        const { drop, advance, overlap } = makeDrop(Type);
        advance(499);
        expect(overlap).not.toHaveBeenCalled();
        advance(1);
        expect(overlap).toHaveBeenCalledWith(drop.scene.player, drop, drop.touch, undefined, drop);
    });

    it("despawns at 120 seconds without collecting", () => {
        const { drop, advance } = makeDrop(Type);
        const collect = vi.fn();
        drop.on("loot:collect", collect);
        advance(119_999);
        expect(drop.destroy).not.toHaveBeenCalled();
        advance(1);
        expect(drop.destroy).toHaveBeenCalledTimes(1);
        expect(collect).not.toHaveBeenCalled();
    });

    it("cancels expiration when collected just before the deadline", () => {
        const { drop, advance } = makeDrop(Type);
        advance(119_999);
        drop.touch();
        advance(1);
        expect(drop.destroy).not.toHaveBeenCalled();
        expect(drop.scene.tweens.add).toHaveBeenCalledTimes(1);
        drop.touch();
        expect(drop.scene.tweens.add).toHaveBeenCalledTimes(1);
    });

    it("cleans timers and overlap once on shutdown and destroy", () => {
        const { drop, advance, events, removeCollider } = makeDrop(Type);
        advance(500);
        events.emit(Scenes.Events.SHUTDOWN);
        drop.destroy();
        advance(120_000);
        expect(drop.destroy).toHaveBeenCalledTimes(1);
        expect(removeCollider).toHaveBeenCalledTimes(1);
        expect(events.listenerCount(Scenes.Events.SHUTDOWN)).toBe(0);
    });
});

it.each([1, 0.5])("keeps a 48px pickup radius at scale %s", (scale) => {
    const { advance, setCircle } = makeDrop(Coin, scale);
    advance(500);
    const radius = PICKUP_RADIUS / scale;
    expect(setCircle).toHaveBeenCalledWith(radius, 16 - radius, 16 - radius);
});

it("pauses the item lifetime with the scene clock", () => {
    const { drop, clock, advance } = makeDrop();
    clock.paused = true;
    advance(120_000);
    expect(drop.destroy).not.toHaveBeenCalled();
    clock.paused = false;
    advance(120_000);
    expect(drop.destroy).toHaveBeenCalledTimes(1);
});
