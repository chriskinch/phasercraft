import { describe, expect, it, vi } from "vitest";
import { Events, Physics, Scenes } from "phaser";
import type { Scene } from "phaser";
import AreaEffect from "./AreaEffect";

// Real Arcade Body geometry (Hallowed Trail / Sanctified Ground scale the zone
// and Hallowed Trail moves it each frame). Only the Sprite is stubbed at the
// entity seam: it carries the transform fields a real Physics.Arcade.Body reads
// (x/y, scale, display origin), so the body's world radius and centre are the
// ones Arcade computes in Body.updateFromGameObject.
vi.mock("phaser", async (importOriginal) => {
    const actual = await importOriginal<typeof import("phaser")>();
    class Sprite extends actual.Events.EventEmitter {
        scene: unknown;
        x: number;
        y: number;
        angle = 0;
        scaleX = 1;
        scaleY = 1;
        width = 200;
        height = 200;
        displayOriginX = 100;
        displayOriginY = 100;
        constructor(scene: unknown, x: number, y: number) {
            super();
            this.scene = scene;
            this.x = x;
            this.y = y;
        }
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

const WORLD = { defaults: {}, bounds: {} };

function makeScene() {
    return {
        events: new Events.EventEmitter(),
        add: { existing: vi.fn() },
        physics: {
            world: {
                enable: (obj: { body?: unknown }) => {
                    obj.body = new Physics.Arcade.Body(WORLD as never, obj as never);
                },
            },
            add: { overlap: vi.fn(() => ({ destroy: vi.fn() })) },
        },
        time: { delayedCall: vi.fn(() => ({ remove: vi.fn() })) },
        game: { getTime: () => 0 },
        active_enemies: {},
        player: {},
    };
}

// The circle Arcade tests overlaps with: centre and radius (halfWidth).
function circle(effect: AreaEffect) {
    effect.body.updateFromGameObject();
    return { x: effect.body.center.x, y: effect.body.center.y, r: effect.body.halfWidth };
}

describe("AreaEffect body geometry (real Arcade Body)", () => {
    it.each([
        ["base", 1, 80],
        ["Hallowed Trail", 0.75, 60],
        ["Sanctified Ground", 1.3, 104],
        ["both", 0.975, 78],
    ])("%s: world radius = range, centred on the sprite", (_name, visualScale, range) => {
        const effect = new AreaEffect(makeScene() as unknown as Scene, 200, 300, 6, range, {
            visualScale,
        });
        const c = circle(effect);
        expect(c.r).toBe(Math.floor(range));
        expect(c.x).toBeCloseTo(effect.x, 0);
        // Height is squashed x0.8 but a circle body tests by halfWidth only.
        expect(c.y).toBeCloseTo(effect.y, 0);
    });

    it("the body follows the target at the Hallowed Trail radius", () => {
        const scene = makeScene();
        const player = { x: 200, y: 286, active: true };
        const effect = new AreaEffect(scene as unknown as Scene, 200, 300, 6, 60, {
            visualScale: 0.75,
            follow: player,
        });
        const start = circle(effect);

        player.x = 350;
        player.y = 120;
        scene.events.emit(Scenes.Events.POST_UPDATE);

        const moved = effect.body.center;
        expect(effect.body.halfWidth).toBe(60);
        expect(moved.x - start.x).toBeCloseTo(150, 0);
        expect(moved.y - start.y).toBeCloseTo(-166, 0);
        expect(moved.x).toBeCloseTo(player.x, 0);
        expect(moved.y).toBeCloseTo(player.y + 7, 0);
    });
});
