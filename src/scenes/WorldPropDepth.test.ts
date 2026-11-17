import { describe, it, expect, vi } from "vitest";
import { Geom, type GameObjects, type Scene, type Tilemaps } from "phaser";
import WorldPropDepth from "./WorldPropDepth";

function setup(width = 16, height = 16, depthAt?: (tile: Tilemaps.Tile) => number | undefined) {
    const sprites: ReturnType<typeof sprite>[] = [];
    function sprite() {
        const s = {
            frame: { name: "initial" },
            setTexture: vi.fn(() => s),
            setPosition: vi.fn(() => s),
            setScale: vi.fn(() => s),
            setRotation: vi.fn(() => s),
            setFlip: vi.fn(() => s),
            setAlpha: vi.fn(() => s),
            setTint: vi.fn(() => s),
            setDepth: vi.fn(() => s),
            setVisible: vi.fn(() => s),
            destroy: vi.fn(),
        };
        return s;
    }
    const texture = { key: "props", has: vi.fn(() => false), add: vi.fn() };
    const tiles = new Map<string, ReturnType<typeof tile>>();
    function tile(x: number, y: number, properties = {}) {
        const t = {
            x,
            y,
            index: 101,
            visible: true,
            alpha: 0.5,
            tint: 0xffffff,
            rotation: 0,
            flipX: false,
            flipY: false,
            properties,
            tileset: {
                name: "mixed props",
                image: texture,
                tileWidth: width,
                tileHeight: height,
                tileOffset: { x: 0, y: 0 },
                maxAnimationLength: 0,
                getAnimatedTileId: vi.fn((index: number, _time: number) => index),
                getTileTextureCoordinates: vi.fn(() => ({ x: 16, y: 32 })),
            },
        };
        tiles.set(`${x},${y}`, t);
        return t;
    }
    const layer = {
        layer: {
            width: 100,
            height: 100,
            data: [
                [{ tileset: { tileWidth: width, tileHeight: height, tileOffset: { x: 0, y: 0 } } }],
            ],
        },
        tilemap: { tileWidth: 16, tileHeight: 16 },
        timeElapsed: 0,
        scaleX: 2,
        scaleY: 2,
        alpha: 1,
        visible: true,
        getTileAt: vi.fn((x: number, y: number) => tiles.get(`${x},${y}`)),
        worldToTileXY: (x: number, y: number, _snap: boolean, out: { x: number; y: number }) =>
            Object.assign(out, { x: Math.floor(x / 32), y: Math.floor(y / 32) }),
        tileToWorldXY: (x: number, y: number, out: { x: number; y: number }) =>
            Object.assign(out, { x: x * 32, y: y * 32 }),
    };
    const camera = {
        width: 800,
        height: 400,
        zoomX: 1,
        zoomY: 1,
        worldView: { x: 0, y: 0, width: 800, height: 400 },
        getScroll: (x: number, y: number, out: { x: number; y: number }) =>
            Object.assign(out, { x: x - 400, y: y - 200 }),
    };
    const scene = {
        cameras: { main: camera },
        add: {
            sprite: vi.fn(() => {
                const s = sprite();
                sprites.push(s);
                return s;
            }),
        },
    };
    const depth = new WorldPropDepth(scene as unknown as Scene, [
        { layer: layer as unknown as Tilemaps.TilemapLayer, depthAt },
    ]);
    const rect = new Geom.Rectangle(300, 100, 48, 64);
    const model = {
        getBounds: (out: Geom.Rectangle) => Geom.Rectangle.CopyFrom(rect, out),
    } as GameObjects.Sprite;
    const draw = (...models: GameObjects.Sprite[]) => {
        depth.begin({ x: 400, y: 200 });
        models.forEach((m) => depth.add(m));
        depth.end();
    };
    return { depth, layer, tile, texture, sprites, scene, rect, model, draw, camera };
}

describe("WorldPropDepth", () => {
    it("uses the map's ground footprint for a foreground cap", () => {
        const { tile, draw, model, sprites } = setup(16, 16, () => 119);
        tile(10, 3);
        draw(model);
        expect(sprites[0]!.setDepth).toHaveBeenCalledWith(119);
    });
    it("sorts both cap and base on the prop ground, so actors can pass either side", () => {
        const { tile, draw, model, sprites } = setup();
        tile(10, 3, { sortBase: 1 });
        tile(10, 4);
        draw(model);
        expect(sprites).toHaveLength(2);
        sprites.forEach((s) => expect(s.setDepth).toHaveBeenCalledWith(160));
        // Feet at 150 are behind the whole prop; feet at 170 are in front.
        expect(150).toBeLessThan(160);
        expect(170).toBeGreaterThan(160);
    });
    it("keeps bridge decks and paths on the ground", () => {
        const { tile, draw, model, sprites } = setup();
        const floor = tile(10, 3, { ground: true });
        draw(model);
        expect(sprites).toHaveLength(0);
        expect(floor.visible).toBe(true);
    });
    it("uses atlas coordinates and preserves tile transforms and alpha", () => {
        const { tile, draw, model, sprites, texture } = setup();
        const t = tile(10, 3);
        t.flipX = true;
        t.rotation = Math.PI / 2;
        draw(model);
        expect(texture.add).toHaveBeenCalledWith(expect.any(String), 0, 16, 32, 16, 16);
        expect(sprites[0]!.setPosition).toHaveBeenCalledWith(336, 112);
        expect(sprites[0]!.setFlip).toHaveBeenCalledWith(true, false);
        expect(sprites[0]!.setRotation).toHaveBeenCalledWith(Math.PI / 2);
        expect(sprites[0]!.setAlpha).toHaveBeenCalledWith(0.5);
        expect(t.visible).toBe(false); // no double-drawn translucent edges
    });
    it("keeps tile animations playing while actors stand still", () => {
        const { tile, draw, model, layer, sprites } = setup();
        const t = tile(10, 3);
        t.tileset.maxAnimationLength = 2;
        t.tileset.getAnimatedTileId.mockImplementation((_index, time) => (time < 100 ? 101 : 102));
        draw(model);
        layer.getTileAt.mockClear();
        layer.timeElapsed = 150;
        draw(model);
        expect(sprites[0]!.setTexture).toHaveBeenLastCalledWith(
            "props",
            "world-depth:mixed props:102"
        );
        expect(layer.getTileAt).not.toHaveBeenCalled();
    });
    it("covers a giant model even when its centre is offscreen", () => {
        const { tile, draw, model, sprites, rect } = setup();
        rect.setTo(750, 0, 400, 350);
        tile(24, 10);
        draw(model);
        expect(sprites).toHaveLength(1);
    });
    it("finds a wide bench whose anchor cell lies left of the model", () => {
        const { tile, draw, model, sprites, rect } = setup(48, 16);
        rect.setTo(380, 100, 20, 50);
        tile(9, 3);
        draw(model);
        expect(sprites).toHaveLength(1);
        expect(sprites[0]!.setDepth).toHaveBeenCalledWith(128);
    });
    it("anchors a single-cell tall prop on its full height", () => {
        const { tile, draw, model, sprites } = setup(16, 48);
        tile(10, 3);
        draw(model);
        expect(sprites[0]!.setDepth).toHaveBeenCalledWith(192);
    });
    it("does not scan models entirely outside the camera", () => {
        const { draw, model, layer, rect } = setup();
        rect.x = 1000;
        draw(model);
        expect(layer.getTileAt).not.toHaveBeenCalled();
    });
    it("deduplicates overlapping actors and skips unchanged tile windows", () => {
        const { tile, draw, model, layer, sprites, rect } = setup();
        tile(10, 3);
        draw(model, model);
        const count = layer.getTileAt.mock.calls.length;
        rect.x += 1;
        draw(model, model);
        expect(layer.getTileAt).toHaveBeenCalledTimes(count);
        expect(sprites).toHaveLength(1);
    });
    it("redraws after movement, size changes, and explicit invalidation", () => {
        const { tile, draw, model, layer, depth, rect } = setup();
        tile(10, 3);
        draw(model);
        layer.getTileAt.mockClear();
        rect.width = 150;
        draw(model);
        expect(layer.getTileAt).toHaveBeenCalledWith(14, 3);
        layer.getTileAt.mockClear();
        rect.x += 32;
        draw(model);
        expect(layer.getTileAt).toHaveBeenCalledWith(15, 3);
        layer.getTileAt.mockClear();
        depth.invalidate();
        draw(model);
        expect(layer.getTileAt).toHaveBeenCalled();
    });
    it("restores batched tiles and parks pooled sprites when actors leave", () => {
        const { tile, draw, model, sprites } = setup();
        const t = tile(10, 3);
        draw(model);
        draw();
        expect(t.visible).toBe(true);
        expect(sprites[0]!.setVisible).toHaveBeenLastCalledWith(false);
        draw(model);
        expect(sprites).toHaveLength(1);
    });
    it("releases sprites and restores tiles idempotently on scene shutdown", () => {
        const { tile, draw, model, sprites, depth } = setup();
        const t = tile(10, 3);
        draw(model);
        depth.cleanup();
        depth.cleanup();
        expect(t.visible).toBe(true);
        expect(sprites[0]!.destroy).toHaveBeenCalledOnce();
    });
});
