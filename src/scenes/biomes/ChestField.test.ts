import { beforeEach, describe, expect, it, vi } from "vitest";
import { Events } from "phaser";
import store from "@store";
import { requestPoi, setPoiPrompt } from "@store/runtimeReducer";
import { dropLoot } from "@entities/Loot/dropLoot";
import { chestLoot } from "@/lib/chestLoot";
import { CHEST_FRAMES } from "@entities/Chest/Chest";
import ChestField, { chestGrid, type ChestFieldOptions } from "./ChestField";

vi.mock("@entities/Loot/dropLoot", () => ({ dropLoot: vi.fn() }));

const TILE = 32;

function fakeScene() {
    const images: Array<{
        frame: number;
        setFrame: ReturnType<typeof vi.fn>;
        destroy: () => void;
    }> = [];
    const image = (_x: number, _y: number, _key: string, frame: number) => {
        const tile = {
            frame,
            setOrigin: () => tile,
            setScale: () => tile,
            setDepth: () => tile,
            setFrame: vi.fn((next: number) => {
                tile.frame = next;
                return tile;
            }),
            destroy: vi.fn(),
        };
        images.push(tile);
        return tile;
    };
    const removeCollider = vi.fn();
    const scene = {
        events: new Events.EventEmitter(),
        add: { image },
        physics: { world: { removeCollider } },
        cameras: { main: { worldView: { x: 0, y: 0 }, zoom: 1, x: 0, y: 0 } },
    };
    return { scene, images, removeCollider };
}

function setup(overrides: Partial<ChestFieldOptions> = {}) {
    const { scene, images, removeCollider } = fakeScene();
    // Feet (y + height/2) just below the chest's base row at 100,100.
    const player = { x: 110, y: 120, height: 32, alive: true };
    const collider = {};
    const field = new ChestField({
        scene: scene as unknown as ChestFieldOptions["scene"],
        placements: [{ id: "chest-0", size: "small", x: 100, y: 100 }],
        texture: "forestProps",
        tileSize: TILE,
        player: () => player,
        collide: () => [collider as Phaser.Physics.Arcade.Collider],
        difficultyAt: () => 2,
        pool: ["boar"],
        random: () => 0.5,
        ...overrides,
    });
    return { field, scene, images, player, removeCollider, collider };
}

describe("chestGrid", () => {
    it("marks the cells under each chest's base row", () => {
        const grid = chestGrid(
            [
                { x: 32, y: 64, width: 32, height: 32 },
                { x: 96, y: 0, width: 64, height: 32 },
            ],
            TILE,
            6,
            3
        );
        const blocked = grid.cells.flatMap((cell, i) => (cell ? [i] : []));
        // (1,2) for the small chest; (3,0) and (4,0) for the large one.
        expect(blocked).toEqual([3, 4, 13]);
        expect(grid).toMatchObject({ cols: 6, rows: 3 });
    });

    it("ignores cells off the map", () => {
        const grid = chestGrid([{ x: 160, y: 64, width: 64, height: 32 }], TILE, 6, 3);
        expect(grid.cells.flatMap((cell, i) => (cell ? [i] : []))).toEqual([17]);
    });
});

describe("ChestField", () => {
    beforeEach(() => {
        vi.mocked(dropLoot).mockClear();
        store.dispatch(setPoiPrompt(null));
    });

    it("draws a closed chest and shows Open beside it", () => {
        const { field, images, scene } = setup();

        expect(images.map((tile) => tile.frame)).toEqual(CHEST_FRAMES.small.closed.flat());
        scene.events.emit("render");
        expect(store.getState().runtime.poiPrompt).toMatchObject({ poi: "chest-0", label: "Open" });
        field.cleanup();
    });

    it("hides Open when the player is out of reach", () => {
        const { field, player, scene } = setup();
        player.y = 400;

        scene.events.emit("render");
        expect(store.getState().runtime.poiPrompt).toBeNull();
        field.cleanup();
    });

    it("opens once on tap: open frames, loot spilled, button gone", () => {
        const { field, images, scene } = setup();
        scene.events.emit("render");

        store.dispatch(requestPoi("chest-0"));

        expect(images.map((tile) => tile.frame)).toEqual(CHEST_FRAMES.small.open.flat());
        expect(dropLoot).toHaveBeenCalledTimes(1);
        const [table, context] = vi.mocked(dropLoot).mock.calls[0]!;
        expect(table).toEqual(chestLoot("small", "boar", 2, () => 0.5).loot_table);
        expect(context).toMatchObject({ x: 116, y: 132, boss: false, difficulty: 2 });
        expect(store.getState().runtime.poiRequest).toBeNull();
        expect(store.getState().runtime.poiPrompt).toBeNull();

        store.dispatch(requestPoi("chest-0"));
        expect(field.open(field.chests[0]!)).toBe(false);
        expect(dropLoot).toHaveBeenCalledTimes(1);
        field.cleanup();
    });

    it("drops a large chest's miniboss-tier table", () => {
        const { field } = setup({
            placements: [{ id: "chest-0", size: "large", x: 100, y: 100 }],
        });

        field.open(field.chests[0]!);

        const [table, context] = vi.mocked(dropLoot).mock.calls[0]!;
        expect(table).toEqual(chestLoot("large", "boar", 2, () => 0.5).loot_table);
        expect(context).toMatchObject({ boss: true });
        field.cleanup();
    });

    it("ignores a tap once the player has walked away", () => {
        const { field, player } = setup();
        player.y = 400;

        store.dispatch(requestPoi("chest-0"));

        expect(dropLoot).not.toHaveBeenCalled();
        expect(store.getState().runtime.poiRequest).toBeNull();
        field.cleanup();
    });

    it("blocks every chest's base row once, through collide", () => {
        const collide = vi.fn(() => []);
        const { field } = setup({
            placements: [
                { id: "chest-0", size: "small", x: 100, y: 100 },
                { id: "chest-1", size: "large", x: 200, y: 100 },
            ],
            collide,
        });
        expect(collide).toHaveBeenCalledTimes(1);
        expect(collide).toHaveBeenCalledWith([
            { x: 100, y: 100, width: TILE, height: TILE },
            { x: 200, y: 100, width: 2 * TILE, height: TILE },
        ]);
        field.cleanup();
    });

    it("cleans up once: colliders, button, subscription and chests", () => {
        const { field, scene, images, removeCollider, collider } = setup();
        scene.events.emit("render");

        field.cleanup();
        field.cleanup();

        expect(removeCollider).toHaveBeenCalledTimes(1);
        expect(removeCollider).toHaveBeenCalledWith(collider);
        expect(store.getState().runtime.poiPrompt).toBeNull();
        images.forEach((tile) => expect(tile.destroy).toHaveBeenCalledTimes(1));
        store.dispatch(requestPoi("chest-0"));
        expect(dropLoot).not.toHaveBeenCalled();
        expect(scene.events.listenerCount("render")).toBe(0);
    });
});
