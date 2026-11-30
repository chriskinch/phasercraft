import { describe, it, expect, vi } from "vitest";
import { Events, Scenes } from "phaser";
import type { Scene } from "phaser";
import AreaEffect from "./AreaEffect";
import { SPELL_VALUES } from "@/lib/spellValues";

// Sprite stubbed at the entity seam so the real AreaEffect constructor can run
// against a fake scene without booting the renderer/texture manager. The stub
// is a real EventEmitter so DESTROY/overlap events behave as in Phaser.
vi.mock("phaser", async (importOriginal) => {
    const actual = await importOriginal<typeof import("phaser")>();
    class Sprite extends actual.Events.EventEmitter {
        scene: unknown;
        texture: string;
        width = 128;
        x: number;
        y: number;
        constructor(scene: unknown, x: number, y: number, texture: string) {
            super();
            this.scene = scene;
            this.texture = texture;
            this.x = x;
            this.y = y;
        }
        scaleX = 1;
        scaleY = 1;
        setScale(x: number, y: number): this {
            this.scaleX = x;
            this.scaleY = y;
            return this;
        }
        setPosition(x: number, y: number): this {
            this.x = x;
            this.y = y;
            return this;
        }
        destroy(): void {
            this.emit(actual.GameObjects.Events.DESTROY, this);
            this.removeAllListeners();
        }
    }
    return { ...actual, GameObjects: { ...actual.GameObjects, Sprite } };
});

const ENEMIES = { group: "active_enemies" };
const PLAYER = { name: "player", uuid: "p1" };

function makeScene() {
    const colliders: { destroy: ReturnType<typeof vi.fn>; object1: unknown }[] = [];
    const timer = { remove: vi.fn() };
    let now = 0;
    const scene = {
        events: new Events.EventEmitter(),
        add: { existing: vi.fn() },
        physics: {
            world: {
                enable: vi.fn((obj: { body?: unknown }) => {
                    obj.body = {
                        setCircle: vi.fn(),
                        isCircle: false,
                        updateFromGameObject: vi.fn(),
                    };
                }),
            },
            add: {
                overlap: vi.fn((object1: unknown) => {
                    const collider = { destroy: vi.fn(), object1 };
                    colliders.push(collider);
                    return collider;
                }),
            },
        },
        time: { delayedCall: vi.fn(() => timer) },
        game: { getTime: () => now },
        active_enemies: ENEMIES,
        player: PLAYER,
    };
    return {
        scene,
        colliders,
        timer,
        setNow: (t: number) => {
            now = t;
        },
    };
}

function build(options?: ConstructorParameters<typeof AreaEffect>[5]) {
    const fake = makeScene();
    const effect = new AreaEffect(fake.scene as unknown as Scene, 0, 0, 6, 40, options);
    return { ...fake, effect };
}

describe("AreaEffect options", () => {
    it("defaults to the consecration texture and overlaps enemies and the player", () => {
        const { effect, colliders, scene } = build();

        expect((effect as unknown as { texture: string }).texture).toBe("consecration");
        expect(colliders.map((c) => c.object1)).toEqual([ENEMIES, PLAYER]);
        expect(effect.playerCollider).toBeDefined();
        expect(effect.interval).toBe(SPELL_VALUES.Consecration.interval);
        expect(scene.time.delayedCall).toHaveBeenCalledWith(6000, expect.any(Function), [], effect);
    });

    it("uses a custom texture", () => {
        const { effect } = build({ texture: "miasma" });

        expect((effect as unknown as { texture: string }).texture).toBe("miasma");
    });

    it("enemy-only mode never registers a player overlap", () => {
        const { effect, colliders } = build({ targets: "enemies" });

        expect(colliders.map((c) => c.object1)).toEqual([ENEMIES]);
        expect(effect.playerCollider).toBeUndefined();
    });

    it("throttles each target by the configured interval", () => {
        const { effect, setNow } = build({ targets: "enemies", interval: 0.5 });
        const enemy = { name: "imp", uuid: "e1" };
        const onEnemy = vi.fn();
        effect.on("enemy:area:overlap", onEnemy);

        setNow(1000);
        expect(effect.throttle(enemy as never)).toBe(true);
        effect.overlap(enemy as never);
        setNow(1400);
        expect(effect.throttle(enemy as never)).toBe(false);
        setNow(1501);
        expect(effect.throttle(enemy as never)).toBe(true);
        expect(onEnemy).toHaveBeenCalledWith(enemy);
    });
});

describe("AreaEffect follow (Hallowed Trail)", () => {
    function follow() {
        const target = { x: 100, y: 50, active: true };
        const fake = makeScene();
        const effect = new AreaEffect(fake.scene as unknown as Scene, 100, 64, 6, 40, {
            follow: target,
        });
        const postUpdate = () => fake.scene.events.emit(Scenes.Events.POST_UPDATE);
        return { ...fake, effect, target, postUpdate };
    }

    it("tracks the target at its cast offset and syncs the body each frame", () => {
        const { effect, target, postUpdate } = follow();
        // Sprite sits 7 px above the given y: offset (0, +7) from the target.
        expect([effect.x, effect.y]).toEqual([100, 57]);

        target.x = 160;
        target.y = 20;
        postUpdate();

        expect([effect.x, effect.y]).toEqual([160, 27]);
        expect(effect.body.updateFromGameObject).toHaveBeenCalledTimes(1);
    });

    it("does not move a non-following effect", () => {
        const { effect, scene } = build();
        expect(scene.events.listenerCount(Scenes.Events.POST_UPDATE)).toBe(0);
        scene.events.emit(Scenes.Events.POST_UPDATE);
        expect([effect.x, effect.y]).toEqual([0, -7]);
    });

    it("stops following, and stays put, once the target goes inactive", () => {
        const { effect, target, scene, postUpdate } = follow();
        target.active = false;
        target.x = 300;
        postUpdate();

        expect([effect.x, effect.y]).toEqual([100, 57]);
        expect(scene.events.listenerCount(Scenes.Events.POST_UPDATE)).toBe(0);
    });

    it("releases the per-frame listener when the lifespan ends", () => {
        const { effect, scene, target, postUpdate } = follow();
        const [[, expire]] = scene.time.delayedCall.mock.calls as unknown as [[number, () => void]];
        expire();

        expect(scene.events.listenerCount(Scenes.Events.POST_UPDATE)).toBe(0);
        target.x = 300;
        postUpdate();
        expect(effect.x).toBe(100);
    });

    it("releases the per-frame listener on scene SHUTDOWN, idempotently with destroy", () => {
        const { effect, scene } = follow();
        scene.events.emit(Scenes.Events.SHUTDOWN);
        expect(scene.events.listenerCount(Scenes.Events.POST_UPDATE)).toBe(0);
        expect(() => effect.destroy()).not.toThrow();
        expect(scene.events.listenerCount(Scenes.Events.SHUTDOWN)).toBe(0);
    });
});

describe("AreaEffect lifecycle", () => {
    it("releases colliders, timer and its SHUTDOWN listener on destroy", () => {
        const { effect, colliders, timer, scene } = build({ targets: "enemies" });

        effect.destroy();

        expect(timer.remove).toHaveBeenCalledTimes(1);
        expect(colliders[0]!.destroy).toHaveBeenCalledTimes(1);
        expect(scene.events.listenerCount(Scenes.Events.SHUTDOWN)).toBe(0);
    });

    it("cleans up on scene SHUTDOWN, then destroy releases nothing twice", () => {
        const { effect, colliders, timer, scene } = build();

        scene.events.emit(Scenes.Events.SHUTDOWN);
        effect.destroy();

        expect(timer.remove).toHaveBeenCalledTimes(1);
        colliders.forEach((c) => expect(c.destroy).toHaveBeenCalledTimes(1));
        expect(effect.enemyCollider).toBeUndefined();
        expect(effect.playerCollider).toBeUndefined();
    });
});

// Regression test for issue #328. Constructor-free fake on the real prototype.
interface AreaEffectUnderTest {
    lifespanTimer?: { remove: ReturnType<typeof vi.fn> };
    enemyCollider?: { destroy: ReturnType<typeof vi.fn> };
    playerCollider?: { destroy: ReturnType<typeof vi.fn> };
    cleanup(): void;
}

function makeAreaEffect(): AreaEffectUnderTest {
    const effect = Object.create(AreaEffect.prototype) as AreaEffectUnderTest;
    effect.lifespanTimer = { remove: vi.fn() };
    effect.enemyCollider = { destroy: vi.fn() };
    effect.playerCollider = { destroy: vi.fn() };
    return effect;
}

describe("AreaEffect.cleanup", () => {
    it("removes the lifespan timer and both overlap colliders", () => {
        const effect = makeAreaEffect();
        const { lifespanTimer, enemyCollider, playerCollider } = effect;

        effect.cleanup();

        expect(lifespanTimer!.remove).toHaveBeenCalledTimes(1);
        expect(enemyCollider!.destroy).toHaveBeenCalledTimes(1);
        expect(playerCollider!.destroy).toHaveBeenCalledTimes(1);
    });

    it("is idempotent — a second cleanup releases nothing twice", () => {
        const effect = makeAreaEffect();
        const { lifespanTimer, enemyCollider, playerCollider } = effect;

        effect.cleanup();
        expect(() => effect.cleanup()).not.toThrow();

        expect(lifespanTimer!.remove).toHaveBeenCalledTimes(1);
        expect(enemyCollider!.destroy).toHaveBeenCalledTimes(1);
        expect(playerCollider!.destroy).toHaveBeenCalledTimes(1);
    });

    // Arcade multiplies a circle body's radius and offset by the sprite scale
    // (Body.setCircle, updateFromGameObject): the effective radius is
    // radius * scale and the centre is x + scale * (offset - width / 2) + radius * scale.
    it.each([1, 1.3])("keeps the body radius and centre true at visualScale %s", (visualScale) => {
        const { scene } = makeScene();
        const effect = new AreaEffect(scene as unknown as Scene, 0, 0, 5, 104, { visualScale });
        const [radius, offX, offY] = (
            effect.body.setCircle as unknown as { mock: { calls: number[][] } }
        ).mock.calls[0]!;
        const sprite = effect as unknown as { scaleX: number; scaleY: number; width: number };
        expect(radius! * sprite.scaleX).toBeCloseTo(104);
        expect(sprite.scaleX).toBeCloseTo(visualScale);
        const centreX = sprite.scaleX * (offX! - sprite.width / 2 + radius!);
        const centreY = sprite.scaleY * (offY! - sprite.width / 2 + radius!);
        expect(centreX).toBeCloseTo(0);
        expect(centreY).toBeCloseTo(0);
    });
});
