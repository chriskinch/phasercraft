import { describe, it, expect, vi } from "vitest";
import { GameObjects } from "phaser";
import { sortAtFeet, sortCharacter, tileGroundDepth } from "./worldDepth";

function model(y: number, height: number, scale = 1, originY = 0.5, parentScale = 1) {
    const sprite = Object.assign(Object.create(GameObjects.Sprite.prototype), {
        x: 0,
        y,
        width: 24,
        height,
        scaleX: 1,
        scaleY: scale,
        frame: { realWidth: 24, realHeight: height },
        originX: 0.5,
        originY,
        rotation: 0,
        parentContainer: {
            getBoundsTransformMatrix: () =>
                new GameObjects.Components.TransformMatrix(1, 0, 0, parentScale, 0, 100),
        },
    });
    return sprite as unknown as GameObjects.Sprite;
}

function target() {
    const object = {
        depth: 0,
        setDepth: vi.fn((depth: number) => {
            object.depth = depth;
        }),
    };
    return object;
}

describe("world ground depth", () => {
    it.each([24, 32, 48, 224])(
        "uses rendered feet for a %ipx model, including parent scale",
        (height) => {
            const object = target();
            sortCharacter(Object.assign(object, { hero: model(5, height, 2, 0.5, 3) }));
            expect(object.depth).toBe(100 + 3 * (5 + height));
        }
    );
    it.each([0, 0.5, 1])("supports origin %s for enemies and object sprites", (origin) => {
        const sprite = model(5, 40, 2, origin, 2);
        const enemy = Object.assign(target(), { monster: sprite });
        sortCharacter(enemy);
        expect(enemy.depth).toBe(100 + 2 * (5 + (1 - origin) * 80));
        const prop = target();
        sortAtFeet(prop, sprite);
        expect(prop.depth).toBe(enemy.depth);
    });
    it("does not sort again while feet stay still", () => {
        const actor = Object.assign(target(), { hero: model(0, 32, 2) });
        sortCharacter(actor);
        sortCharacter(actor);
        expect(actor.setDepth).toHaveBeenCalledOnce();
    });
    it("anchors every row of a tall prop to the same ground position", () => {
        expect(tileGroundDepth(320, 32, 2)).toBe(416);
        expect(tileGroundDepth(352, 32, 1)).toBe(416);
        expect(tileGroundDepth(384, 32)).toBe(416);
    });
});
