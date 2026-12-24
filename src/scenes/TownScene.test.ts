import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { GameObjects, Geom, Scenes, Tilemaps } from "phaser";
import { toggleUi } from "@store/gameReducer";
import { clearPoiRequest, setPoiPrompt } from "@store/runtimeReducer";
import type { DepthLayer } from "./WorldPropDepth";
import TownScene from "./TownScene";
import townMapData from "../../public/graphics/tilesets/town-tiled-project.tmj?raw";
import { BIOMES } from "./biomes/biomes";
import store from "@store";

// Lifecycle/race coverage for the travel-request bridge added alongside the
// biome picker (highest-risk part of that change): the store subscription
// must be released in shutdown() (idempotently), and onTravelRequest must
// clear the request before handing off to BiomeScene so a stale or
// in-flight request cannot fire twice or leak into the next scene.
//
// Mocking at the entity seam per the Phase 2 convention: a constructor-free
// fake built on the real prototype, rather than booting Phaser.

interface FakeZone {
    getBounds(): Geom.Rectangle;
    getData(key: string): string;
}

interface SceneUnderTest {
    player: {
        x: number;
        y: number;
        cleanup: ReturnType<typeof vi.fn>;
        getBounds?: () => Geom.Rectangle;
    };
    config: { type?: string; biome?: string; arrival?: string };
    arrivingAtGate?: boolean;
    townMap?: unknown;
    getGateSpawn(): { x: number; y: number } | null;
    UI: { cleanup: ReturnType<typeof vi.fn> };
    input: { off: ReturnType<typeof vi.fn> };
    collisionIdleTimer?: { destroy: ReturnType<typeof vi.fn> };
    travelSubscription?: ReturnType<typeof vi.fn>;
    interactionZones?: { getChildren(): FakeZone[] };
    cameras?: {
        main: { worldView: { x: number; y: number }; zoom: number; x: number; y: number };
    };
    events?: { off: ReturnType<typeof vi.fn> };
    poiSubscription?: ReturnType<typeof vi.fn>;
    scene: { start: ReturnType<typeof vi.fn> };
    shutdown(): void;
    publishPoiPrompt(): void;
    onPoiRequest(poi: string | null): void;
    onTravelRequest(destination: string | null): void;
    init(config: { type?: string; biome?: string; arrival?: string } | undefined): void;
    handleInteraction(type: string, poi: string, displayName: string): void;
    updateInteractions(): void;
}

function makeScene(overrides: Partial<SceneUnderTest> = {}): SceneUnderTest {
    const scene = Object.create(TownScene.prototype) as SceneUnderTest;
    scene.player = { x: 12, y: 34, cleanup: vi.fn() };
    scene.config = { type: "Warrior" };
    scene.UI = { cleanup: vi.fn() };
    scene.input = { off: vi.fn() };
    scene.scene = { start: vi.fn() };
    Object.assign(scene, overrides);
    return scene;
}

beforeEach(() => {
    vi.spyOn(store, "dispatch").mockImplementation((action) => action);
});

afterEach(() => {
    vi.restoreAllMocks();
});

describe("TownScene.shutdown", () => {
    it("releases the travel-request store subscription", () => {
        const unsubscribe = vi.fn();
        const scene = makeScene({ travelSubscription: unsubscribe });

        scene.shutdown();

        expect(unsubscribe).toHaveBeenCalledTimes(1);
        expect(scene.travelSubscription).toBeUndefined();
    });

    it("is idempotent — calling it twice does not unsubscribe twice", () => {
        const unsubscribe = vi.fn();
        const scene = makeScene({ travelSubscription: unsubscribe });

        scene.shutdown();
        scene.shutdown();

        expect(unsubscribe).toHaveBeenCalledTimes(1);
    });

    it("does not throw when there is no travel subscription to release", () => {
        const scene = makeScene();

        expect(() => scene.shutdown()).not.toThrow();
    });

    it("also runs UI and player cleanup", () => {
        const scene = makeScene();

        scene.shutdown();

        expect(scene.UI.cleanup).toHaveBeenCalled();
        expect(scene.player.cleanup).toHaveBeenCalled();
    });
});

describe("TownScene.init", () => {
    it("keeps the class it was started with", () => {
        vi.spyOn(store, "getState").mockReturnValue({
            game: { character: "Mage" },
        } as ReturnType<typeof store.getState>);
        const scene = makeScene();

        scene.init({ type: "Warrior" });

        expect(scene.config.type).toBe("Warrior");
    });

    it("falls back to the store's character when started without one", () => {
        // GameOverScene's restart starts the town with no data; if the town was
        // never started with a class (Start Location "combat"), its data has no
        // `type` either.
        vi.spyOn(store, "getState").mockReturnValue({
            game: { character: "Mage" },
        } as ReturnType<typeof store.getState>);
        const scene = makeScene();

        scene.init({});

        expect(scene.config.type).toBe("Mage");
    });

    it("forwards the resolved class to BiomeScene on travel", () => {
        vi.spyOn(store, "getState").mockReturnValue({
            game: { character: "Mage" },
        } as ReturnType<typeof store.getState>);
        const scene = makeScene();

        scene.init(undefined);
        scene.onTravelRequest("forest");

        expect(scene.scene.start).toHaveBeenCalledWith("BiomeScene", {
            type: "Mage",
            biome: "forest",
        });
    });
});

describe("TownScene gate arrival", () => {
    it("flags a gate arrival and does not forward `arrival` to BiomeScene", () => {
        const scene = makeScene();

        scene.init({ type: "Warrior", biome: "forest", arrival: "gate" });

        expect(scene.arrivingAtGate).toBe(true);
        expect(scene.config).toEqual({ type: "Warrior", biome: "forest" });
    });

    it("uses the default spawn when started without `arrival`", () => {
        const scene = makeScene();

        scene.init({ type: "Warrior" });

        expect(scene.arrivingAtGate).toBe(false);
    });

    it("places the gate spawn just north of the entrance POI, clear of its zone", () => {
        const scene = makeScene();
        scene.townMap = {
            getObjectLayer: () => ({
                objects: [
                    { name: "home", x: 45, y: 103.5 },
                    { name: "entrance", x: 296.5, y: 479.5 },
                ],
            }),
        };

        const spawn = scene.getGateSpawn();

        // POIs are scaled 2x; the entrance zone is 32px centred on the POI.
        expect(spawn?.x).toBe(593);
        expect(spawn!.y).toBeLessThan(959 - 16);
    });

    it("returns null when the map has no entrance POI", () => {
        const scene = makeScene();
        scene.townMap = { getObjectLayer: () => ({ objects: [] }) };

        expect(scene.getGateSpawn()).toBeNull();
    });
});

describe("TownScene.onTravelRequest", () => {
    // Every biome open, so these cover the hand-off; locks have their own test.
    const withAllUnlocked = () => {
        const real = store.getState();
        vi.spyOn(store, "getState").mockReturnValue({
            ...real,
            game: { ...real.game, unlockedBiomes: ["forest", "desert", "tundra"] },
        });
    };
    beforeEach(withAllUnlocked);

    it("refuses a locked biome and clears the request (#1155)", () => {
        const real = store.getState();
        vi.spyOn(store, "getState").mockReturnValue({
            ...real,
            game: { ...real.game, unlockedBiomes: ["forest"] },
        });
        const scene = makeScene();

        scene.onTravelRequest("desert");

        expect(store.dispatch).toHaveBeenCalledWith({
            type: "CLEAR_TRAVEL_REQUEST",
            payload: undefined,
        });
        expect(scene.scene.start).not.toHaveBeenCalled();
    });

    it("ignores a null request", () => {
        const scene = makeScene();

        scene.onTravelRequest(null);

        expect(store.dispatch).not.toHaveBeenCalled();
        expect(scene.scene.start).not.toHaveBeenCalled();
    });

    it("ignores 'town' — that destination is for the biome scenes to consume", () => {
        const scene = makeScene();

        scene.onTravelRequest("town");

        expect(store.dispatch).not.toHaveBeenCalled();
        expect(scene.scene.start).not.toHaveBeenCalled();
    });

    it("ignores an unknown biome id rather than starting a broken scene", () => {
        const scene = makeScene();

        scene.onTravelRequest("swamp");

        expect(store.dispatch).not.toHaveBeenCalled();
        expect(scene.scene.start).not.toHaveBeenCalled();
    });

    it("clears the request before handing off, so it cannot fire twice", () => {
        const unsubscribe = vi.fn();
        const scene = makeScene({ travelSubscription: unsubscribe });

        scene.onTravelRequest("desert");

        expect(store.dispatch).toHaveBeenCalledWith({
            type: "CLEAR_TRAVEL_REQUEST",
            payload: undefined,
        });
        expect(scene.scene.start).toHaveBeenCalledWith("BiomeScene", {
            type: "Warrior",
            biome: "desert",
        });
    });

    it("leaves teardown to the SHUTDOWN event rather than calling shutdown() itself", () => {
        // scene.start() stops this scene and fires SHUTDOWN, which is where
        // cleanup is wired (see the shutdown describe above). Calling shutdown()
        // by hand here as well would tear the scene down twice, and it is not
        // the documented lifecycle hook.
        const unsubscribe = vi.fn();
        const scene = makeScene({ travelSubscription: unsubscribe });

        scene.onTravelRequest("desert");

        expect(unsubscribe).not.toHaveBeenCalled();
        expect(scene.UI.cleanup).not.toHaveBeenCalled();
        expect(scene.player.cleanup).not.toHaveBeenCalled();
    });

    it("saves the player position and starts the requested biome", () => {
        const scene = makeScene();

        scene.onTravelRequest("tundra");

        expect(store.dispatch).toHaveBeenCalledWith({
            type: "SET_PLAYER_POSITION",
            payload: { position: { x: 12, y: 34 } },
        });
        expect(store.dispatch).toHaveBeenCalledWith({
            type: "SET_CURRENT_AREA",
            payload: { area: "tundra" },
        });
        expect(scene.scene.start).toHaveBeenCalledWith("BiomeScene", {
            type: "Warrior",
            biome: BIOMES.tundra.id,
        });
    });
});

describe("TownScene.handleInteraction", () => {
    it("opens the matching shop overlay for a shop POI", () => {
        const scene = makeScene();

        scene.handleInteraction("shop", "armory", "Armory");

        // Mirrors the dungeon path: switchUi records the previous screen, toggleUi
        // flips the overlay on. The POI name doubles as the UI menu-registry key.
        expect(store.dispatch).toHaveBeenCalledWith({
            type: "SWITCH_UI",
            payload: { menu: "armory" },
        });
        expect(store.dispatch).toHaveBeenCalledWith({
            type: "TOGGLE_UI",
            payload: { menu: "armory" },
        });
    });
});

describe("TownScene.updateInteractions", () => {
    const makeZone = (poi: string, type: string, name: string, rect: Geom.Rectangle): FakeZone => ({
        getBounds: () => rect,
        getData: (key: string) => ({ poi, type, name })[key] ?? "",
    });

    function sceneStandingOn(playerRect: Geom.Rectangle, zones: FakeZone[]): SceneUnderTest {
        const scene = makeScene();
        scene.player.getBounds = () => playerRect;
        scene.interactionZones = { getChildren: () => zones };
        scene.cameras = { main: { worldView: { x: 30, y: 20 }, zoom: 1, x: 0, y: 0 } };
        scene.events = { off: vi.fn() };
        return scene;
    }

    const inZone = new Geom.Rectangle(100, 100, 16, 16);
    const away = new Geom.Rectangle(500, 500, 16, 16);
    const zoneRect = new Geom.Rectangle(90, 90, 40, 40);
    const prompts = () =>
        vi
            .mocked(store.dispatch)
            .mock.calls.map(([action]) => action)
            .filter((action) => action.type === setPoiPrompt.type);

    it("standing on a POI shows its button instead of opening its UI", () => {
        const scene = sceneStandingOn(inZone, [makeZone("armory", "shop", "Armory", zoneRect)]);
        const spy = vi.spyOn(scene, "handleInteraction").mockImplementation(() => {});

        scene.updateInteractions();
        scene.publishPoiPrompt();

        expect(spy).not.toHaveBeenCalled();
        expect(store.dispatch).not.toHaveBeenCalledWith(toggleUi("armory"));
        // Centred half a player-height above the zone, in screen px (camera scrolled by 30, 20).
        expect(prompts()).toEqual([setPoiPrompt({ poi: "armory", label: "Enter", x: 80, y: 62 })]);
    });

    it("publishes only on change, and clears the button on leaving", () => {
        const scene = sceneStandingOn(inZone, [makeZone("armory", "shop", "Armory", zoneRect)]);

        scene.updateInteractions();
        scene.publishPoiPrompt();
        scene.updateInteractions();
        scene.publishPoiPrompt(); // unchanged — no dispatch
        scene.player.getBounds = () => away;
        scene.updateInteractions();
        scene.publishPoiPrompt();
        scene.publishPoiPrompt();

        expect(prompts()).toEqual([
            setPoiPrompt({ poi: "armory", label: "Enter", x: 80, y: 62 }),
            setPoiPrompt(null),
        ]);
    });

    it("follows the camera while the player walks inside the zone", () => {
        const scene = sceneStandingOn(inZone, [makeZone("armory", "shop", "Armory", zoneRect)]);

        scene.updateInteractions();
        scene.publishPoiPrompt();
        scene.cameras!.main.worldView.x = 40;
        scene.publishPoiPrompt();

        expect(prompts().at(-1)).toEqual(
            setPoiPrompt({ poi: "armory", label: "Enter", x: 70, y: 62 })
        );
    });

    it("stays pinned to the POI, half a player-height up, as the player moves in the zone", () => {
        const scene = sceneStandingOn(inZone, [makeZone("armory", "shop", "Armory", zoneRect)]);

        scene.updateInteractions();
        scene.publishPoiPrompt();
        scene.player.getBounds = () => new Geom.Rectangle(110, 115, 16, 16);
        scene.updateInteractions();
        scene.publishPoiPrompt(); // same POI, same spot — no dispatch

        expect(prompts()).toEqual([setPoiPrompt({ poi: "armory", label: "Enter", x: 80, y: 62 })]);
    });

    it("labels the gate Travel and gives log-only POIs no button", () => {
        const gate = sceneStandingOn(inZone, [
            makeZone("entrance", "dungeon", "Enter Dungeon", zoneRect),
        ]);
        gate.updateInteractions();
        gate.publishPoiPrompt();
        expect(prompts()).toEqual([
            setPoiPrompt({ poi: "entrance", label: "Travel", x: 80, y: 62 }),
        ]);

        vi.mocked(store.dispatch).mockClear();
        const home = sceneStandingOn(inZone, [makeZone("home", "inn", "Home", zoneRect)]);
        home.updateInteractions();
        home.publishPoiPrompt();
        expect(prompts()).toEqual([]);
    });

    it("a tap interacts with the POI the player stands on", () => {
        const scene = sceneStandingOn(inZone, [makeZone("armory", "shop", "Armory", zoneRect)]);
        const spy = vi.spyOn(scene, "handleInteraction").mockImplementation(() => {});

        scene.updateInteractions();
        scene.onPoiRequest("armory");

        expect(store.dispatch).toHaveBeenCalledWith(clearPoiRequest());
        expect(spy).toHaveBeenCalledWith("shop", "armory", "Armory");
    });

    it("drops a stale tap for a POI the player has left", () => {
        const scene = sceneStandingOn(inZone, [makeZone("armory", "shop", "Armory", zoneRect)]);
        const spy = vi.spyOn(scene, "handleInteraction").mockImplementation(() => {});

        scene.updateInteractions();
        scene.player.getBounds = () => away;
        scene.updateInteractions();
        scene.onPoiRequest("armory");
        scene.onPoiRequest(null);

        expect(store.dispatch).toHaveBeenCalledWith(clearPoiRequest());
        expect(spy).not.toHaveBeenCalled();
    });

    it("shutdown clears the button and releases its listeners, once", () => {
        const unsubscribe = vi.fn();
        const scene = sceneStandingOn(inZone, [makeZone("armory", "shop", "Armory", zoneRect)]);
        scene.poiSubscription = unsubscribe;
        scene.updateInteractions();
        scene.publishPoiPrompt();

        scene.shutdown();
        scene.shutdown();

        expect(unsubscribe).toHaveBeenCalledTimes(1);
        expect(scene.events!.off).toHaveBeenCalledWith(
            Scenes.Events.RENDER,
            scene.publishPoiPrompt,
            scene
        );
        expect(prompts().at(-1)).toEqual(setPoiPrompt(null));
        expect(prompts()).toHaveLength(2);
    });
});

// Altar of Ascension (docs/specs/ascension.md, step 6).
describe("TownScene altar", () => {
    type AltarScene = SceneUnderTest & {
        arrivingAtAltar: boolean;
        trialSubscription?: ReturnType<typeof vi.fn>;
        altarLabel?: { setText: ReturnType<typeof vi.fn> };
        onTrialRequest(second: string | null): void;
    };

    const withGame = (game: object) =>
        vi.spyOn(store, "getState").mockReturnValue({ game } as ReturnType<typeof store.getState>);
    const atLevel = (currentLevel: number) => ({ currentLevel, xpRemaining: 0, toNextLevel: 0 });
    const pickerOpened = () =>
        vi
            .mocked(store.dispatch)
            .mock.calls.some(
                ([action]) =>
                    (action as { type: string }).type === "TOGGLE_UI" &&
                    (action as unknown as { payload: { menu: string } }).payload.menu === "altar"
            );

    it("opens the path picker at level 50 while not ascended", () => {
        withGame({ level: atLevel(50), ascension: null });
        const scene = makeScene() as AltarScene;

        scene.handleInteraction("altar", "altar", "Altar of Ascension");

        expect(pickerOpened()).toBe(true);
    });

    it("below level 50 shows the 'Reach level 50' hint instead", () => {
        withGame({ level: atLevel(49), ascension: null });
        const scene = makeScene() as AltarScene;
        scene.altarLabel = { setText: vi.fn() };

        scene.handleInteraction("altar", "altar", "Altar of Ascension");

        expect(pickerOpened()).toBe(false);
        expect(scene.altarLabel.setText).toHaveBeenCalledWith("Reach level 50");
    });

    it("opens the picker in respec mode once ascended (step 7b)", () => {
        withGame({ level: atLevel(60), ascension: { class: "paladin", second: "Cleric" } });
        const scene = makeScene() as AltarScene;

        scene.handleInteraction("altar", "altar", "Altar of Ascension");

        expect(pickerOpened()).toBe(true);
    });

    it("shows the button after reaching level 50 while standing on the locked altar", () => {
        withGame({ level: atLevel(49), ascension: null });
        const scene = makeScene() as AltarScene;
        scene.altarLabel = { setText: vi.fn() };
        scene.cameras = { main: { worldView: { x: 0, y: 0 }, zoom: 1, x: 0, y: 0 } };
        scene.player.getBounds = () => new Geom.Rectangle(100, 100, 16, 16);
        scene.interactionZones = {
            getChildren: () => [
                {
                    getBounds: () => new Geom.Rectangle(90, 90, 40, 40),
                    getData: (key) =>
                        ({ poi: "altar", type: "altar", name: "Altar of Ascension" })[key] ?? "",
                },
            ],
        };
        const prompts = () =>
            vi
                .mocked(store.dispatch)
                .mock.calls.map(([action]) => action)
                .filter((action) => action.type === setPoiPrompt.type);

        // Locked: no button, the hint stays; a stale tap does nothing.
        scene.updateInteractions();
        scene.publishPoiPrompt();
        scene.onPoiRequest("altar");
        expect(prompts()).toEqual([]);
        expect(pickerOpened()).toBe(false);
        expect(scene.altarLabel.setText).toHaveBeenLastCalledWith("Reach level 50");

        withGame({ level: atLevel(50), ascension: null });
        scene.updateInteractions();
        scene.publishPoiPrompt();

        expect(prompts()).toEqual([setPoiPrompt({ poi: "altar", label: "Enter", x: 110, y: 82 })]);
        expect(pickerOpened()).toBe(false);
        expect(scene.altarLabel.setText).toHaveBeenLastCalledWith("Altar of Ascension");

        scene.onPoiRequest("altar");
        expect(pickerOpened()).toBe(true);

        // Back below the gate (god mode): the button goes.
        withGame({ level: atLevel(49), ascension: null });
        scene.updateInteractions();
        scene.publishPoiPrompt();
        expect(prompts().at(-1)).toEqual(setPoiPrompt(null));
    });

    it("refreshes the level hint away from the altar without opening the picker", () => {
        withGame({ level: atLevel(49), ascension: null });
        const scene = makeScene() as AltarScene;
        scene.altarLabel = { setText: vi.fn() };
        scene.player.getBounds = () => new Geom.Rectangle(0, 0, 16, 16);
        scene.interactionZones = { getChildren: () => [] };

        scene.updateInteractions();
        expect(scene.altarLabel.setText).toHaveBeenLastCalledWith("Reach level 50");

        withGame({ level: atLevel(50), ascension: null });
        scene.updateInteractions();

        expect(scene.altarLabel.setText).toHaveBeenLastCalledWith("Altar of Ascension");
        expect(pickerOpened()).toBe(false);
    });

    it("starts the trial with the pick, clearing the request first", () => {
        withGame({ level: atLevel(50), ascension: null });
        const scene = makeScene() as AltarScene;

        scene.onTrialRequest("Cleric");

        expect(store.dispatch).toHaveBeenCalledWith({ type: "CLEAR_TRIAL_REQUEST" });
        expect(store.dispatch).toHaveBeenCalledWith({
            type: "SET_CURRENT_AREA",
            payload: { area: "trial" },
        });
        expect(scene.scene.start).toHaveBeenCalledWith("TrialScene", {
            type: "Warrior",
            second: "Cleric",
        });
    });

    it("drops a stale request the altar would not offer", () => {
        withGame({ level: atLevel(20), ascension: null });
        const scene = makeScene() as AltarScene;

        scene.onTrialRequest("Cleric");
        scene.onTrialRequest(null);

        expect(store.dispatch).toHaveBeenCalledWith({ type: "CLEAR_TRIAL_REQUEST" });
        expect(scene.scene.start).not.toHaveBeenCalled();
    });

    it("flags an altar arrival and does not forward `arrival`", () => {
        const scene = makeScene() as AltarScene;

        scene.init({ type: "Warrior", arrival: "altar" });

        expect(scene.arrivingAtAltar).toBe(true);
        expect(scene.arrivingAtGate).toBe(false);
        expect(scene.config).toEqual({ type: "Warrior" });
    });

    it("shutdown releases the trial-request subscription, once", () => {
        const unsubscribe = vi.fn();
        const scene = makeScene() as AltarScene;
        scene.trialSubscription = unsubscribe;

        scene.shutdown();
        scene.shutdown();

        expect(unsubscribe).toHaveBeenCalledTimes(1);
    });
});

describe("TownScene authored tile layers", () => {
    it("keeps terrain props and structure faces below actors; only foreground caps occlude", () => {
        const scene = makeScene() as SceneUnderTest & {
            createTownEnvironment(): void;
            propDepth: { layers: DepthLayer[] };
        };
        const names = [
            "terrain",
            "terrain props",
            "terrain flairs",
            "structure",
            "structure foreground",
        ];
        const layers = names.map((name) => {
            const layer = Object.create(Tilemaps.TilemapLayer.prototype);
            Object.assign(layer, {
                layer: { name, data: [], width: 30, height: 30 },
                tilemap: { tileWidth: 16, tileHeight: 16 },
                x: 0,
                y: 0,
                scaleX: 2,
                scaleY: 2,
                setScale: vi.fn(),
                setDepth: vi.fn(),
            });
            return layer as Tilemaps.TilemapLayer;
        });
        const map = {
            widthInPixels: 480,
            heightInPixels: 480,
            layers: names.map((name) => ({ name })),
            addTilesetImage: vi.fn(() => ({ setSpacing: vi.fn() })),
            createLayer: vi.fn((name: string) => layers[names.indexOf(name)]),
            getObjectLayer: vi.fn(() => ({
                objects: [{ x: 324, y: 416, width: 145, height: 11.5 }],
            })),
        };
        Object.assign(scene, {
            make: { tilemap: vi.fn(() => map) },
            createObjectLayers: vi.fn(),
            physics: { world: { setBounds: vi.fn() } },
            cameras: { main: { setBounds: vi.fn() } },
        });
        scene.createTownEnvironment();
        expect(map.createLayer.mock.calls.map(([name]) => name)).toEqual(names);
        expect(scene.propDepth.layers.map(({ layer }) => layer.layer.name)).toEqual([
            "structure foreground",
        ]);
        expect(
            scene.propDepth.layers[0]!.depthAt!({
                pixelX: 336,
                pixelY: 400,
                width: 16,
                height: 16,
            } as Tilemaps.Tile)
        ).toBe(855);
        scene.shutdown();
    });
});

describe("town shop depth", () => {
    const map = JSON.parse(townMapData) as {
        layers: {
            name: string;
            objects?: {
                id: number;
                name: string;
                x: number;
                y: number;
                width: number;
                height: number;
            }[];
        }[];
    };
    const footprints = map.layers
        .find((layer) => layer.name === "collision map")!
        .objects!.map((object) => ({
            left: object.x,
            top: object.y,
            right: object.x + object.width,
            bottom: object.y + object.height,
        }));

    it.each([
        ["armory", 435, [136, 237, 150, 238, 239]],
        ["alchemist", 500, [138, 148, 240, 241]],
        ["arcanum", 501, [139, 149, 244, 245]],
    ] as const)("sorts all pieces of %s together", (_name, depth, ids) => {
        const sprites = new Map<number, GameObjects.Sprite>();
        const scene = Object.create(TownScene.prototype) as {
            createObjectLayers(
                footprints: { left: number; top: number; right: number; bottom: number }[]
            ): void;
        };
        Object.assign(scene, {
            townMap: {
                getObjectLayer: (name: string) => map.layers.find((layer) => layer.name === name),
                createFromObjects: (name: string) =>
                    (map.layers.find((layer) => layer.name === name)?.objects ?? []).map(
                        (object) => {
                            const sprite = Object.create(
                                GameObjects.Sprite.prototype
                            ) as GameObjects.Sprite;
                            Object.defineProperty(sprite, "displayWidth", {
                                value: object.width * 2,
                            });
                            Object.defineProperty(sprite, "displayHeight", {
                                value: object.height * 2,
                            });
                            Object.assign(sprite, {
                                name: object.name,
                                x: object.x + object.width / 2,
                                y: object.y - object.height / 2,
                                depth: 0,
                                setScale: vi.fn(),
                                setX(this: GameObjects.Sprite, value: number) {
                                    this.x = value;
                                },
                                setY(this: GameObjects.Sprite, value: number) {
                                    this.y = value;
                                },
                                getBottomCenter(point: { y: number }) {
                                    point.y = object.y * 2;
                                },
                                setDepth(this: GameObjects.Sprite, value: number) {
                                    this.depth = value;
                                },
                            });
                            sprites.set(object.id, sprite);
                            return sprite;
                        }
                    ),
            },
            depthObjects: [],
            addAnimationsToSprite: vi.fn(),
        });
        scene.createObjectLayers(footprints);
        for (const id of ids) {
            expect(sprites.get(id)?.depth, `map object ${id}`).toBe(depth);
        }
        // Nearby unattached crates keep their own collision footprint.
        expect(sprites.get(155)?.depth).toBe(444);
        expect(sprites.get(212)?.depth).toBe(412);
    });
});
