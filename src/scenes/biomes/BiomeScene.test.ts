import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { statMultiplierForLevel } from "@helpers/levelBands";
import { Events } from "phaser";
import BiomeScene from "./BiomeScene";
import type { SpawnHost, default as SpawnDirector } from "./SpawnDirector";
import type { WalkabilityGrid } from "@helpers/walkability";
import { DESPAWN_DELAY_MS, SPAWN_INTERVAL_MS } from "@config/area";
import { MINIBOSS_SCALE } from "@entities/Enemy/Miniboss";
import { ROAR_EDGE_MARGIN } from "@entities/UI/MinibossRoar";
import { DEFAULT_SETTINGS, writeSettings } from "@services/settingsStorage";
import { BIOMES, BIOME_IDS, DEFAULT_BIOME, resolveBiome } from "./biomes";
import store from "@store";
import { clearDebugSpawnRequest } from "@store/gameReducer";
import enemyTypes from "@config/enemies";
import type { EnemyConfig } from "@/types/game";

// The area loop: a SpawnDirector (tested on its own in SpawnDirector.test.ts)
// populates the area, counts kills and brings on the miniboss. These tests cover
// the scene's side of it: wiring the director to the clock, the death events,
// game over and shutdown, and the host adapter it reads the world through.
//
// These methods only touch scene fields, the clock and the event emitter, so we
// run them against a minimal fake scene built on the real prototype — mocking at
// the entity seam rather than booting Phaser (the Phase 2 convention).

interface FakeTimer {
    remove: ReturnType<typeof vi.fn>;
}

interface FakeDirector {
    stop: ReturnType<typeof vi.fn>;
    tick: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    onEnemyDead: ReturnType<typeof vi.fn>;
}

interface SceneUnderTest {
    time: { delayedCall: ReturnType<typeof vi.fn>; addEvent: ReturnType<typeof vi.fn> };
    area_cleared_timer?: FakeTimer;
    spawn_timer?: FakeTimer;
    area_cleared_ui: { setVisible: ReturnType<typeof vi.fn> };
    enemy_pool: string[];
    area_cleared: boolean;
    game_over: boolean;
    director: FakeDirector;
    biome: (typeof BIOMES)[keyof typeof BIOMES];
    config: { type?: string; biome?: string };
    init(config: { type?: string; biome?: string }): void;
    startArea(): void;
    onEnemyDead(enemy: object): void;
    announceMiniboss(miniboss: { x: number; y: number }): void;
    areaCleared(): void;
    removeAreaClearedTimer(): void;
    gameOver(): void;
    shutdown(): void;
    travel_subscription?: ReturnType<typeof vi.fn>;
    debug_spawn_subscription?: ReturnType<typeof vi.fn>;
    onDebugSpawnRequest(request: { id: string; miniboss: boolean } | null): unknown;
    spawnEnemy: ReturnType<typeof vi.fn>;
    spawnMiniboss: ReturnType<typeof vi.fn>;
    spawnHost(): SpawnHost<never, string>;
    difficultyAt(point: { x: number; y: number }): number;
    player_start: { x: number; y: number };
    max_spawn_distance: number;
    textures: { getFrame: ReturnType<typeof vi.fn> };
    spawn_grid: WalkabilityGrid;
    physics: {
        pause: ReturnType<typeof vi.fn>;
        world: {
            removeCollider: ReturnType<typeof vi.fn>;
            bounds?: { left: number; top: number; right: number; bottom: number };
        };
        add?: { collider: ReturnType<typeof vi.fn> };
    };
    map_colliders: object[];
    collision_layers: object[];
    prop_depth?: {
        cleanup: ReturnType<typeof vi.fn>;
        begin: ReturnType<typeof vi.fn>;
        add: ReturnType<typeof vi.fn>;
        end: ReturnType<typeof vi.fn>;
    };
    prop_layers: object[];
    setupMapCollisions(): void;
    updatePropOverlays(): void;
    sortCharactersByFeet(): void;
    add: { sprite: ReturnType<typeof vi.fn> };
    map: {
        tileWidth: number;
        tileHeight: number;
        width?: number;
        height?: number;
        getObjectLayer?: ReturnType<typeof vi.fn>;
    };
    anchor_packs?: { update(): void; isTriggered(id: number): boolean };
    spawnAnchorPack(anchor: object, members: object[]): unknown[];
    enemyFootprint: (id: string, miniboss: boolean) => { width: number; height: number };
    scale: { width: number; height: number };
    enemies: {
        runChildUpdate: boolean;
        getChildren: ReturnType<typeof vi.fn>;
        children?: Set<object>;
        name?: string;
    };
    UI: { cleanup: ReturnType<typeof vi.fn> };
    selected?: object | null;
    player: {
        cleanup: ReturnType<typeof vi.fn>;
        alive: boolean;
        x: number;
        y: number;
        body?: { velocity: { x: number; y: number } };
        height?: number;
        setDepth?: ReturnType<typeof vi.fn>;
    };
    input: { off: ReturnType<typeof vi.fn>; activePointer: object };
    cursors: { esc: { isDown: boolean } };
    events: {
        on: ReturnType<typeof vi.fn>;
        off: ReturnType<typeof vi.fn>;
        once: ReturnType<typeof vi.fn>;
        emit: ReturnType<typeof vi.fn>;
    };
}

function makeScene(overrides: Partial<SceneUnderTest> = {}): {
    scene: SceneUnderTest;
    pending: FakeTimer;
    spawnTimer: FakeTimer;
} {
    const pending: FakeTimer = { remove: vi.fn() };
    const spawnTimer: FakeTimer = { remove: vi.fn() };
    const scene = Object.create(BiomeScene.prototype) as SceneUnderTest;
    scene.time = { delayedCall: vi.fn(() => pending), addEvent: vi.fn(() => spawnTimer) };
    scene.area_cleared_ui = { setVisible: vi.fn() };
    scene.enemy_pool = ["baby-ghoul", "ghoul"];
    scene.area_cleared = false;
    scene.game_over = false;
    scene.director = {
        stop: vi.fn(),
        tick: vi.fn(),
        update: vi.fn(),
        onEnemyDead: vi.fn(),
    };
    scene.biome = BIOMES[DEFAULT_BIOME];
    scene.physics = { pause: vi.fn(), world: { removeCollider: vi.fn() } };
    // Object.create() skips field initialisers, so the tilemap collision state
    // the scene sets up in create() has to be seeded here.
    scene.map_colliders = [];
    scene.collision_layers = [];
    scene.prop_layers = [];
    scene.map = { tileWidth: 16, tileHeight: 16, getObjectLayer: vi.fn(() => null) };
    scene.add = { sprite: vi.fn() };
    scene.enemies = { runChildUpdate: true, getChildren: vi.fn(() => []) };
    scene.UI = { cleanup: vi.fn() };
    scene.player = { cleanup: vi.fn(), alive: false, x: 0, y: 0 };
    scene.player_start = { x: 0, y: 0 };
    scene.max_spawn_distance = 1000;
    scene.input = { off: vi.fn(), activePointer: {} };
    scene.cursors = { esc: { isDown: false } };
    scene.events = { on: vi.fn(), off: vi.fn(), once: vi.fn(), emit: vi.fn() };
    scene.spawnEnemy = vi.fn();
    scene.spawnMiniboss = vi.fn();
    Object.assign(scene, overrides);
    return { scene, pending, spawnTimer };
}

beforeEach(() => {
    vi.spyOn(store, "dispatch").mockImplementation((action) => action);
});

afterEach(() => {
    vi.restoreAllMocks();
    // Some tests persist Debug spawn overrides; never let them leak onward.
    localStorage.clear();
});

describe("BiomeScene.startArea", () => {
    it("registers the death listener exactly once across re-entry", () => {
        const { scene } = makeScene();

        scene.startArea();

        expect(scene.events.off).toHaveBeenCalledWith("enemy:dead", scene.onEnemyDead, scene);
        expect(scene.events.on).toHaveBeenCalledWith("enemy:dead", scene.onEnemyDead, scene);
    });

    it("applies the spawn overrides on area entry, Debug mode off", () => {
        writeSettings({
            ...DEFAULT_SETTINGS,
            godMode: true,
            debug: false,
            spawnRadiusOverride: 300,
        });
        const { scene } = makeScene();

        scene.startArea();

        // startArea() swapped the fake for a real director built from the tuning.
        const director = scene.director as unknown as { tuning: { radiusOverride: number } };
        expect(director.tuning.radiusOverride).toBe(300);
    });

    it("builds the spawn debug overlay only when Debug and its toggle are both on", () => {
        const graphics = { setDepth: vi.fn(() => graphics), destroy: vi.fn() };
        const withAdd = () => {
            const { scene } = makeScene();
            (scene as unknown as { add: object }).add = {
                sprite: vi.fn(),
                graphics: vi.fn(() => graphics),
            };
            return scene as SceneUnderTest & {
                add: { graphics: ReturnType<typeof vi.fn> };
                spawn_overlay?: object;
            };
        };

        writeSettings({
            ...DEFAULT_SETTINGS,
            godMode: true,
            debug: true,
            spawnDebugOverlay: false,
        });
        const off = withAdd();
        off.startArea();
        expect(off.spawn_overlay).toBeUndefined();

        writeSettings({
            ...DEFAULT_SETTINGS,
            godMode: true,
            debug: false,
            spawnDebugOverlay: true,
        });
        const debugOff = withAdd();
        debugOff.startArea();
        expect(debugOff.spawn_overlay).toBeUndefined();

        writeSettings({ ...DEFAULT_SETTINGS, godMode: true, debug: true, spawnDebugOverlay: true });
        const on = withAdd();
        on.startArea();
        expect(on.spawn_overlay).toBeDefined();
        expect(on.add.graphics).toHaveBeenCalledTimes(1);

        // Re-entry replaces it, releasing the old one.
        on.startArea();
        expect(graphics.destroy).toHaveBeenCalledTimes(1);
    });

    it("builds the miniboss chance readout only when Debug and its toggle are both on", () => {
        const text = {
            text: "",
            setTint: vi.fn(() => text),
            setOrigin: vi.fn(() => text),
            setScrollFactor: vi.fn(() => text),
            setDepth: vi.fn(() => text),
            setPosition: vi.fn(() => text),
            destroy: vi.fn(),
        };
        const withAdd = () => {
            const { scene } = makeScene();
            Object.assign(scene, {
                add: { sprite: vi.fn(), bitmapText: vi.fn(() => text) },
                zone: { x: 0, y: 0, width: 800, height: 600, originX: 0, originY: 0 },
            });
            return scene as SceneUnderTest & { miniboss_readout?: object };
        };

        writeSettings({ ...DEFAULT_SETTINGS, godMode: true, debug: true });
        const off = withAdd();
        off.startArea();
        expect(off.miniboss_readout).toBeUndefined();

        writeSettings({ ...DEFAULT_SETTINGS, godMode: true, minibossDebugReadout: true });
        const debugOff = withAdd();
        debugOff.startArea();
        expect(debugOff.miniboss_readout).toBeUndefined();

        writeSettings({
            ...DEFAULT_SETTINGS,
            godMode: true,
            debug: true,
            minibossDebugReadout: true,
        });
        const on = withAdd();
        on.startArea();
        expect(on.miniboss_readout).toBeDefined();
        expect(text.setPosition).toHaveBeenCalledWith(800, 0);

        // Re-entry replaces it, releasing the old one.
        on.startArea();
        expect(text.destroy).toHaveBeenCalledTimes(1);
    });

    it("ticks a fresh director on a looping, pause-aware scene timer", () => {
        const { scene, spawnTimer } = makeScene();
        const stale = scene.director;

        scene.startArea();

        expect(scene.director).not.toBe(stale);
        expect(scene.time.addEvent).toHaveBeenCalledTimes(1);
        const config = scene.time.addEvent.mock.calls[0]![0];
        expect(config).toMatchObject({ delay: SPAWN_INTERVAL_MS, loop: true });
        expect(scene.spawn_timer).toBe(spawnTimer);
    });

    it("replaces rather than stacks the spawn timer on re-entry", () => {
        const { scene } = makeScene();
        scene.startArea();
        const first = scene.spawn_timer!;

        scene.startArea();

        expect(first.remove).toHaveBeenCalledWith(false);
    });
});

describe("BiomeScene.announceMiniboss", () => {
    it("listens for miniboss:spawned once per area entry", () => {
        const { scene } = makeScene();

        scene.startArea();

        expect(scene.events.off).toHaveBeenCalledWith(
            "miniboss:spawned",
            scene.announceMiniboss,
            scene
        );
        expect(scene.events.on).toHaveBeenCalledWith(
            "miniboss:spawned",
            scene.announceMiniboss,
            scene
        );
    });

    it("puts ROAR! at the screen edge towards an off-screen miniboss", () => {
        const { scene } = makeScene();
        const text = {
            width: 120,
            height: 50,
            setPosition: vi.fn(() => text),
            once: vi.fn(),
            off: vi.fn(),
            destroy: vi.fn(),
            setOrigin: vi.fn(() => text),
            setScrollFactor: vi.fn(() => text),
            setDepth: vi.fn(() => text),
            setAlpha: vi.fn(() => text),
        };
        const addText = vi.fn(() => text);
        Object.assign(scene, {
            add: { sprite: vi.fn(), bitmapText: addText },
            tweens: { chain: vi.fn(() => ({ stop: vi.fn() })) },
            scale: { width: 800, height: 600 },
            cameras: { main: { zoom: 1, worldView: { x: 4600, y: 4700 } } },
        });
        scene.player = { ...scene.player, x: 5000, y: 5000 };

        // Due right of the player, well off the 800px-wide screen.
        scene.announceMiniboss({ x: 6000, y: 5000 });

        // Screen: player centred at (400, 300), miniboss due right; the word is
        // inset from the right edge by half its 120px width plus the margin.
        expect(text.setPosition).toHaveBeenCalledWith(800 - 60 - ROAR_EDGE_MARGIN, 300);
    });

    it("stops listening on shutdown", () => {
        const { scene } = makeScene();

        scene.shutdown();

        expect(scene.events.off).toHaveBeenCalledWith(
            "miniboss:spawned",
            scene.announceMiniboss,
            scene
        );
    });
});

describe("BiomeScene.onEnemyDead", () => {
    it("receives the dying enemy itself through the real enemy:dead event", () => {
        // Enemy.death() emits `enemy:dead` with `this`; the director counts a
        // kill only for an enemy it tracks, so the instance must arrive intact.
        const { scene } = makeScene();
        (scene as unknown as { events: Events.EventEmitter }).events = new Events.EventEmitter();
        scene.player = { ...scene.player, body: { velocity: { x: 0, y: 0 } } };
        scene.startArea();
        const onEnemyDead = vi.spyOn(scene.director, "onEnemyDead");
        const enemy = { x: 0, y: 0, despawn: vi.fn() };

        (scene.events as unknown as Events.EventEmitter).emit("enemy:dead", enemy);

        expect(onEnemyDead).toHaveBeenCalledTimes(1);
        expect(onEnemyDead.mock.calls[0]![0]).toBe(enemy);
    });

    it("hands the death to the director", () => {
        const { scene } = makeScene();
        const enemy = {};

        scene.onEnemyDead(enemy);

        expect(scene.director.onEnemyDead).toHaveBeenCalledWith(enemy);
    });

    it("ignores deaths once the game is over", () => {
        const { scene } = makeScene({ game_over: true });

        scene.onEnemyDead({});

        expect(scene.director.onEnemyDead).not.toHaveBeenCalled();
    });
});

describe("BiomeScene.spawnHost", () => {
    it("only ever picks creatures belonging to the active biome", () => {
        BIOME_IDS.forEach((id) => {
            const { scene } = makeScene({ enemy_pool: BIOMES[id].enemies });
            const host = scene.spawnHost();

            for (let i = 0; i < 20; i++) {
                expect(BIOMES[id].enemies).toContain(host.pickRegular());
                expect(BIOMES[id].enemies).toContain(host.pickMiniboss());
            }
        });
    });

    it("weights species by tier for how far out the player is", () => {
        // An even spread of rolls over [0, 1), so counts are exact proportions.
        const N = 6000;
        const draw = (x: number) => {
            const { scene } = makeScene({ enemy_pool: [...BIOMES.tundra.enemies] });
            scene.player = { ...scene.player, x, y: 0 };
            let i = 0;
            const spy = vi.spyOn(Math, "random").mockImplementation(() => (i++ + 0.5) / N);
            const counts: Record<string, number> = {};
            for (let n = 0; n < N; n++) {
                const id = scene.spawnHost().pickRegular();
                counts[id] = (counts[id] ?? 0) + 1;
            }
            spy.mockRestore();
            return counts;
        };

        // Tundra: egbert tier 3 (weakest), bonecaller tier 6 (strongest, #633).
        const start = draw(0);
        expect(start.egbert! / start.bonecaller!).toBeCloseTo(2, 1);
        const edge = draw(1000);
        expect(edge.bonecaller! / edge.egbert!).toBeCloseTo(3, 1);
        const middle = draw(500);
        expect(middle.bonecaller! / middle.egbert!).toBeCloseTo(1, 1);
    });

    it("sizes a creature by its sprite's default frame, and a miniboss at miniboss scale", () => {
        const { scene } = makeScene();
        scene.textures = { getFrame: vi.fn(() => ({ width: 20, height: 24 })) };
        const host = scene.spawnHost();

        expect(host.footprint("imp", false)).toEqual({ width: 20, height: 24 });
        expect(host.footprint("imp", true)).toEqual({
            width: 20 * MINIBOSS_SCALE,
            height: 24 * MINIBOSS_SCALE,
        });
        expect(scene.textures.getFrame).toHaveBeenCalledWith("imp");
    });

    it("sizes a creature at its own scale, but a miniboss at miniboss scale only", () => {
        const imp = (enemyTypes as Record<string, EnemyConfig>).imp;
        imp!.scale = 1.5;
        try {
            const { scene } = makeScene();
            scene.textures = { getFrame: vi.fn(() => ({ width: 20, height: 24 })) };
            const host = scene.spawnHost();

            expect(host.footprint("imp", false)).toEqual({ width: 30, height: 36 });
            expect(host.footprint("imp", true)).toEqual({
                width: 20 * MINIBOSS_SCALE,
                height: 24 * MINIBOSS_SCALE,
            });
        } finally {
            delete imp!.scale;
        }
    });

    it("checks spawn footprints against the area's spawn grid", () => {
        const { scene } = makeScene();
        // One spawnable 10px tile.
        scene.spawn_grid = {
            width: 1,
            height: 1,
            tileWidth: 10,
            tileHeight: 10,
            spawnable: new Uint8Array([1]),
        };
        const host = scene.spawnHost();

        expect(host.isSpawnable({ x: 1, y: 1, width: 8, height: 8 })).toBe(true);
        expect(host.isSpawnable({ x: 5, y: 5, width: 8, height: 8 })).toBe(false);
    });

    it("reads the player's velocity, treating a missing body as standing still", () => {
        const { scene } = makeScene();
        scene.player = { ...scene.player, body: { velocity: { x: 3, y: -4 } } };
        expect(scene.spawnHost().playerVelocity()).toEqual({ x: 3, y: -4 });

        scene.player = { ...scene.player, body: undefined };
        expect(scene.spawnHost().playerVelocity()).toEqual({ x: 0, y: 0 });
    });

    it("announces each miniboss spawn as miniboss:spawned, with the miniboss", () => {
        const { scene } = makeScene();
        const miniboss = {} as never;

        scene.spawnHost().onMinibossSpawned(miniboss);

        expect(scene.events.emit).toHaveBeenCalledWith("miniboss:spawned", miniboss);
    });

    it("keeps the dormant area-cleared hook wired to the banner", () => {
        const { scene } = makeScene();

        scene.spawnHost().onAreaCleared();

        expect(scene.area_cleared).toBe(true);
    });
});

describe("BiomeScene.onDebugSpawnRequest (#623)", () => {
    // A 40x40 map of 32px tiles, all open land.
    const openGrid = (): WalkabilityGrid => ({
        width: 40,
        height: 40,
        tileWidth: 32,
        tileHeight: 32,
        spawnable: new Uint8Array(40 * 40).fill(1),
    });
    const debugScene = () => {
        const { scene } = makeScene({ spawn_grid: openGrid() });
        scene.player = { ...scene.player, x: 640, y: 640, height: 48 };
        (scene.player as unknown as { width: number }).width = 32;
        scene.player_start = { x: 640, y: 640 };
        scene.textures = { getFrame: vi.fn(() => ({ width: 24, height: 32 })) };
        return scene;
    };

    it("spawns the chosen species as a regular beside, not on, the player", () => {
        const scene = debugScene();

        scene.onDebugSpawnRequest({ id: "satyr", miniboss: false });

        expect(store.dispatch).toHaveBeenCalledWith(clearDebugSpawnRequest());
        expect(scene.spawnMiniboss).not.toHaveBeenCalled();
        expect(scene.spawnEnemy).toHaveBeenCalledTimes(1);
        const [id, at, difficulty] = scene.spawnEnemy.mock.calls[0]!;
        expect(id).toBe("satyr");
        expect(Math.hypot(at.x - 640, at.y - 640)).toBeGreaterThan(24);
        expect(difficulty).toBe(scene.difficultyAt(at));
    });

    it("spawns it as a miniboss when asked", () => {
        const scene = debugScene();

        scene.onDebugSpawnRequest({ id: "ghoul", miniboss: true });

        expect(scene.spawnEnemy).not.toHaveBeenCalled();
        expect(scene.spawnMiniboss).toHaveBeenCalledTimes(1);
        expect(scene.spawnMiniboss.mock.calls[0]![0]).toBe("ghoul");
        // Sized at miniboss scale for the spot search.
        expect(scene.textures.getFrame).toHaveBeenCalledWith("ghoul");
    });

    it("leaves the spawn director alone", () => {
        const scene = debugScene();

        scene.onDebugSpawnRequest({ id: "imp", miniboss: true });

        expect(scene.director.tick).not.toHaveBeenCalled();
        expect(scene.director.onEnemyDead).not.toHaveBeenCalled();
    });

    it("ignores a cleared request, an unknown species, game over and a blocked map", () => {
        const scene = debugScene();
        scene.onDebugSpawnRequest(null);
        expect(store.dispatch).not.toHaveBeenCalled();

        scene.onDebugSpawnRequest({ id: "not-a-creature", miniboss: false });

        const over = debugScene();
        over.game_over = true;
        over.onDebugSpawnRequest({ id: "imp", miniboss: false });

        const blocked = debugScene();
        blocked.spawn_grid = { ...openGrid(), spawnable: new Uint8Array(40 * 40) };
        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
        blocked.onDebugSpawnRequest({ id: "imp", miniboss: false });
        expect(warn).toHaveBeenCalled();

        for (const s of [scene, over, blocked]) {
            expect(s.spawnEnemy).not.toHaveBeenCalled();
            expect(s.spawnMiniboss).not.toHaveBeenCalled();
        }
    });
});

describe("BiomeScene.difficultyAt", () => {
    // Start at the origin; the furthest spawnable tile 1000 px away.
    const at = (biome: keyof typeof BIOMES, point: { x: number; y: number }) => {
        const { scene } = makeScene();
        scene.biome = BIOMES[biome];
        scene.player_start = { x: 0, y: 0 };
        scene.max_spawn_distance = 1000;
        return scene.difficultyAt(point);
    };

    it.each([
        ["forest", 1, 20],
        ["desert", 15, 35],
        ["tundra", 30, 50],
    ] as const)(
        "%s runs from area Lv %s at the start to Lv %s at the far edge (#1153)",
        (biome, start, edge) => {
            expect(at(biome, { x: 0, y: 0 })).toBeCloseTo(statMultiplierForLevel(start));
            expect(at(biome, { x: 600, y: 800 })).toBeCloseTo(statMultiplierForLevel(edge));
            expect(at(biome, { x: 3000, y: 0 })).toBeCloseTo(statMultiplierForLevel(edge));
        }
    );

    it("rises linearly with straight-line distance", () => {
        expect(at("forest", { x: 0, y: 500 })).toBeCloseTo(statMultiplierForLevel(10.5));
    });

    it("is what the spawn host hands the director", () => {
        const { scene } = makeScene();
        scene.player_start = { x: 0, y: 0 };
        scene.max_spawn_distance = 1000;

        expect(scene.spawnHost().difficultyAt({ x: 1000, y: 0 })).toBeCloseTo(
            statMultiplierForLevel(20)
        );
    });

    it("passes the director's difficulty on to the enemy and miniboss it spawns", () => {
        const { scene } = makeScene();
        const host = scene.spawnHost();

        const imp = { pack: null as string | null };
        vi.mocked(scene.spawnEnemy).mockReturnValueOnce(imp as never);
        host.spawnRegular("imp", { x: 1, y: 2 }, 2.5, "pack-7");
        host.spawnMiniboss("ghoul", { x: 3, y: 4 }, 4);

        expect(scene.spawnEnemy).toHaveBeenCalledWith("imp", { x: 1, y: 2 }, 2.5);
        // Its pack (#1175), so packmates wake together.
        expect(imp.pack).toBe("pack-7");
        expect(scene.spawnMiniboss).toHaveBeenCalledWith("ghoul", { x: 3, y: 4 }, 4);
    });
});

describe("BiomeScene.areaCleared", () => {
    it("shows the banner on the scene clock, not a raw setTimeout", () => {
        const setTimeoutSpy = vi.spyOn(globalThis, "setTimeout");
        const { scene } = makeScene();

        scene.areaCleared();

        expect(setTimeoutSpy).not.toHaveBeenCalled();
        expect(scene.time.delayedCall).toHaveBeenCalledTimes(1);
        expect(scene.time.delayedCall.mock.calls[0]![0]).toBe(1500);
        setTimeoutSpy.mockRestore();
    });

    it("stores the timer so cleanup can cancel it", () => {
        const { scene, pending } = makeScene();

        scene.areaCleared();
        expect(scene.area_cleared_timer).toBe(pending);

        scene.removeAreaClearedTimer();
        expect(pending.remove).toHaveBeenCalledWith(false);
        expect(scene.area_cleared_timer).toBeUndefined();
    });

    it("is idempotent — a second call does not stack another banner timer", () => {
        const { scene } = makeScene();

        scene.areaCleared();
        scene.areaCleared();

        expect(scene.time.delayedCall).toHaveBeenCalledTimes(1);
    });
});

describe("BiomeScene.gameOver", () => {
    it("cancels the pending banner timer and stops the area", () => {
        const { scene, pending } = makeScene();
        scene.areaCleared();

        scene.gameOver();

        expect(pending.remove).toHaveBeenCalledWith(false);
        expect(scene.area_cleared_timer).toBeUndefined();
        expect(scene.physics.pause).toHaveBeenCalled();
        expect(scene.events.off).toHaveBeenCalledWith("enemy:dead", scene.onEnemyDead, scene);
    });

    it("stops the director and its spawn timer", () => {
        const { scene, spawnTimer } = makeScene();
        scene.spawn_timer = spawnTimer;

        scene.gameOver();

        expect(scene.director.stop).toHaveBeenCalled();
        expect(spawnTimer.remove).toHaveBeenCalledWith(false);
        expect(scene.spawn_timer).toBeUndefined();
    });
});

describe("BiomeScene.shutdown", () => {
    it("skips a construct group already destroyed by Phaser", () => {
        const { scene } = makeScene();
        const getChildren = vi.fn(() => {
            throw new Error("destroyed group");
        });
        Object.assign(scene, { constructs: { scene: undefined, getChildren } });
        expect(() => scene.shutdown()).not.toThrow();
        expect(getChildren).not.toHaveBeenCalled();
    });

    it("cancels the banner timer, drops the death listener and runs entity cleanup", () => {
        const { scene, pending } = makeScene();
        scene.areaCleared();

        scene.shutdown();

        expect(pending.remove).toHaveBeenCalledWith(false);
        expect(scene.area_cleared_timer).toBeUndefined();
        expect(scene.events.off).toHaveBeenCalledWith("enemy:dead", scene.onEnemyDead, scene);
        expect(scene.UI.cleanup).toHaveBeenCalled();
        expect(scene.player.cleanup).toHaveBeenCalled();
    });

    // #768: the scene instance is reused, so a target selected when the run
    // ended (death or return to town) survived into the next run. Player.update
    // then kept chasing that destroyed enemy's old position via goToRange(),
    // overriding every tap — the player walked off on their own.
    it("drops the selected target so the next run does not chase it", () => {
        const { scene } = makeScene({ selected: { alive: true, x: 10, y: 20 } });

        scene.shutdown();

        expect(scene.selected).toBeNull();
    });

    it("releases the travel-request store subscription", () => {
        const unsubscribe = vi.fn();
        const { scene } = makeScene({ travel_subscription: unsubscribe });

        scene.shutdown();

        expect(unsubscribe).toHaveBeenCalledTimes(1);
        expect(scene.travel_subscription).toBeUndefined();
    });

    it("is idempotent — a second shutdown does not call the subscription's unsubscribe again", () => {
        const unsubscribe = vi.fn();
        const { scene } = makeScene({ travel_subscription: unsubscribe });

        scene.shutdown();
        scene.shutdown();

        expect(unsubscribe).toHaveBeenCalledTimes(1);
    });

    it("releases the debug spawn store subscription, once", () => {
        const unsubscribe = vi.fn();
        const { scene } = makeScene({ debug_spawn_subscription: unsubscribe });

        scene.shutdown();
        scene.shutdown();

        expect(unsubscribe).toHaveBeenCalledTimes(1);
        expect(scene.debug_spawn_subscription).toBeUndefined();
    });

    it("does not throw when there is no travel subscription to release", () => {
        const { scene } = makeScene();

        expect(() => scene.shutdown()).not.toThrow();
    });

    it("releases the spawn debug overlay, once", () => {
        const { scene } = makeScene();
        const overlay = { cleanup: vi.fn() };
        (scene as unknown as { spawn_overlay?: object }).spawn_overlay = overlay;

        scene.shutdown();
        scene.shutdown();

        expect(overlay.cleanup).toHaveBeenCalledTimes(1);
    });

    it("releases the miniboss chance readout, once", () => {
        const text = {
            text: "",
            setTint: vi.fn(() => text),
            setOrigin: vi.fn(() => text),
            setScrollFactor: vi.fn(() => text),
            setDepth: vi.fn(() => text),
            setPosition: vi.fn(() => text),
            destroy: vi.fn(),
        };
        const { scene } = makeScene();
        Object.assign(scene, {
            add: { sprite: vi.fn(), bitmapText: vi.fn(() => text) },
            zone: { x: 0, y: 0, width: 800, height: 600, originX: 0, originY: 0 },
        });
        writeSettings({
            ...DEFAULT_SETTINGS,
            godMode: true,
            debug: true,
            minibossDebugReadout: true,
        });
        scene.startArea();

        scene.shutdown();
        scene.shutdown();

        expect(text.destroy).toHaveBeenCalledTimes(1);
        expect(
            (scene as unknown as { miniboss_readout?: object }).miniboss_readout
        ).toBeUndefined();
    });

    it("removes the spawn timer, once", () => {
        const { scene, spawnTimer } = makeScene();
        scene.spawn_timer = spawnTimer;

        scene.shutdown();
        scene.shutdown();

        expect(spawnTimer.remove).toHaveBeenCalledTimes(1);
        expect(scene.spawn_timer).toBeUndefined();
    });

    it("removes every tilemap collider it registered", () => {
        const colliders = [{ id: "terrain" }, { id: "structure" }];
        const { scene } = makeScene({ map_colliders: colliders });

        scene.shutdown();

        expect(scene.physics.world.removeCollider).toHaveBeenCalledTimes(2);
        colliders.forEach((collider) =>
            expect(scene.physics.world.removeCollider).toHaveBeenCalledWith(collider)
        );
        expect(scene.map_colliders).toEqual([]);
    });

    it("removes the enemy-vs-enemy group collider, once", () => {
        const enemy_collider = { id: "enemies" };
        const { scene } = makeScene();
        (scene as unknown as { enemy_collider?: object }).enemy_collider = enemy_collider;

        scene.shutdown();
        scene.shutdown();

        expect(scene.physics.world.removeCollider).toHaveBeenCalledTimes(1);
        expect(scene.physics.world.removeCollider).toHaveBeenCalledWith(enemy_collider);
    });

    it("survives the Arcade world already being torn down", () => {
        // Phaser's physics plugin shuts its world down before the scene's own
        // SHUTDOWN handler runs, so `physics.world` is routinely null here. A
        // throw at this point would skip the rest of shutdown and leak the
        // travel subscription.
        const unsubscribe = vi.fn();
        const { scene } = makeScene({
            map_colliders: [{ id: "terrain" }],
            travel_subscription: unsubscribe,
        });
        (scene.physics as { world: unknown }).world = null;

        expect(() => scene.shutdown()).not.toThrow();
        expect(unsubscribe).toHaveBeenCalledTimes(1);
        expect(scene.map_colliders).toEqual([]);
    });

    it("destroys the prop overlay pool", () => {
        // Scene instances are reused across scene.start(), so a surviving pool
        // would point at sprites the previous visit's display list destroyed.
        const prop_depth = { cleanup: vi.fn(), begin: vi.fn(), add: vi.fn(), end: vi.fn() };
        const { scene } = makeScene({ prop_depth, prop_layers: [{ id: "props" }] });
        scene.shutdown();
        scene.shutdown();
        expect(prop_depth.cleanup).toHaveBeenCalledTimes(1);
        expect(scene.prop_depth).toBeUndefined();
        expect(scene.prop_layers).toEqual([]);
    });

    it("is idempotent — a second shutdown does not re-remove the colliders", () => {
        const { scene } = makeScene({ map_colliders: [{ id: "terrain" }] });

        scene.shutdown();
        scene.shutdown();

        expect(scene.physics.world.removeCollider).toHaveBeenCalledTimes(1);
    });
});

describe("BiomeScene.setupMapCollisions", () => {
    it("routes around the same fine cliff cells that physics collides with", () => {
        const { scene } = makeScene();
        const cliff = {
            x: 100,
            y: 20,
            scaleX: 1,
            scaleY: 1,
            layer: { data: [[{ collides: true, pixelX: 0, pixelY: 0, width: 8, height: 8 }]] },
        };
        const collider = vi.fn();
        Object.assign(scene, { cliff_edges: cliff });
        scene.collision_layers = [];
        scene.player = { ...scene.player, body: { velocity: { x: 0, y: 0 } } };
        Object.assign(scene.physics.world, { bounds: { x: 0, y: 0, width: 200, height: 200 } });
        scene.physics = { ...scene.physics, add: { collider } };
        scene.setupMapCollisions();
        expect(collider).toHaveBeenCalledWith(scene.player, cliff);
        expect(collider).toHaveBeenCalledWith(scene.enemies, cliff);
        const navigation = (
            scene as unknown as { navigation: import("@helpers/pathfinding").default }
        ).navigation;
        expect(
            navigation.firstHit(
                { x: 80, y: 24 },
                { x: 120, y: 24 },
                { x: 0, y: 0, width: 0, height: 0 }
            )
        ).toBeLessThan(1);
    });
    it("collides the map with the enemy group as well as the player", () => {
        // Enemies ignoring water and tree trunks was the visible bug: only the
        // player was ever given a collider. Registering the *group* covers
        // enemies spawned later without re-registering.
        const { scene } = makeScene();
        const layers = [
            { id: "terrain", layer: { data: [] } },
            { id: "structure", layer: { data: [] } },
        ];
        const collider = vi.fn((a, b) => ({ a, b }));
        scene.collision_layers = layers;
        scene.player = { ...scene.player, body: { velocity: { x: 0, y: 0 } } };
        scene.enemies = { ...scene.enemies, name: "enemy-group" };
        scene.physics = { ...scene.physics, add: { collider } };

        scene.setupMapCollisions();

        // One collider per body per collidable layer.
        expect(collider).toHaveBeenCalledTimes(4);
        for (const layer of layers) {
            expect(collider).toHaveBeenCalledWith(scene.player, layer);
            expect(collider).toHaveBeenCalledWith(scene.enemies, layer);
        }
        expect(scene.map_colliders).toHaveLength(4);
    });

    it("registers nothing when the player has no body yet", () => {
        const { scene } = makeScene();
        const collider = vi.fn();
        scene.collision_layers = [{ id: "terrain" }];
        scene.player = { ...scene.player, body: undefined };
        scene.physics = { ...scene.physics, add: { collider } };

        scene.setupMapCollisions();

        expect(collider).not.toHaveBeenCalled();
    });
});

describe("BiomeScene.sortCharactersByFeet", () => {
    // Player and Enemy are Containers holding a Sprite at (0,0) with the default
    // 0.5 origin, so `y` is the character's middle. Props sort on their base.
    // Mixing those references let a bush level with the player draw over them.
    function character(y: number, height: number, depth = 0) {
        const fake = {
            y,
            height,
            depth,
            active: true,
            hero: {
                getBottomCenter: (point: { y: number }) => {
                    point.y = fake.y + height / 2;
                },
            },
            setDepth: vi.fn((d: number) => {
                fake.depth = d;
                return fake;
            }),
        };
        return fake;
    }

    // The scene iterates the group's own Set rather than a getChildren() copy.
    function withEnemies(scene: { enemies: object }, enemies: object[]): void {
        Object.assign(scene.enemies, { children: new Set(enemies) });
    }

    it("moves the player's depth from its middle to its feet", () => {
        const { scene } = makeScene();
        const player = { ...scene.player, ...character(500, 40) };
        scene.player = player;
        withEnemies(scene, []);

        scene.sortCharactersByFeet();

        expect(player.setDepth).toHaveBeenCalledWith(520);
    });

    it("applies the same correction to every live enemy", () => {
        const { scene } = makeScene();
        scene.player = { ...scene.player, ...character(500, 40) };
        const alive = character(300, 30);
        const dead = { ...character(400, 30), active: false };
        withEnemies(scene, [alive, dead]);

        scene.sortCharactersByFeet();

        expect(alive.setDepth).toHaveBeenCalledWith(315);
        expect(dead.setDepth).not.toHaveBeenCalled();
    });

    it("keeps a prop level with the player behind them", () => {
        // The reported bug: a bush whose base sits between the player's middle
        // and their feet used to sort in front.
        const { scene } = makeScene();
        const player = { ...scene.player, ...character(500, 40) };
        scene.player = player;
        withEnemies(scene, []);

        scene.sortCharactersByFeet();

        const player_depth = player.setDepth.mock.calls[0]![0];
        const prop_base_between_middle_and_feet = 510;
        expect(player_depth).toBeGreaterThan(prop_base_between_middle_and_feet);
    });

    // Every depth write queues a full display-list sort in Phaser, even when
    // the value is the same, so a character already on its feet is left alone.
    it("does not rewrite a depth that is already on the feet", () => {
        const { scene } = makeScene();
        const player = { ...scene.player, ...character(500, 40, 520) };
        scene.player = player;
        const idle = character(300, 30, 315);
        withEnemies(scene, [idle]);

        scene.sortCharactersByFeet();

        expect(player.setDepth).not.toHaveBeenCalled();
        expect(idle.setDepth).not.toHaveBeenCalled();
    });

    it("writes an enemy's depth only on frames where it moved", () => {
        const { scene } = makeScene();
        scene.player = { ...scene.player, ...character(500, 40, 520) };
        const enemy = character(300, 30);
        withEnemies(scene, [enemy]);

        scene.sortCharactersByFeet(); // first sight: 0 -> 315
        scene.sortCharactersByFeet(); // stood still
        enemy.y = 310;
        scene.sortCharactersByFeet(); // moved: 325
        scene.sortCharactersByFeet(); // stood still

        expect(enemy.setDepth.mock.calls).toEqual([[315], [325]]);
    });
});

describe("BiomeScene.updatePropOverlays", () => {
    it("passes the player and every active enemy model to shared prop sorting", () => {
        const prop_depth = { cleanup: vi.fn(), begin: vi.fn(), add: vi.fn(), end: vi.fn() };
        const { scene } = makeScene({ prop_depth });
        const hero = {};
        const monster = {};
        Object.assign(scene.player, { hero });
        Object.assign(scene.enemies, {
            children: new Set([
                { active: true, monster },
                { active: false, monster: {} },
            ]),
        });
        scene.updatePropOverlays();
        expect(prop_depth.begin).toHaveBeenCalledWith(scene.player);
        expect(prop_depth.add.mock.calls).toEqual([[hero], [monster]]);
        expect(prop_depth.end).toHaveBeenCalledOnce();
    });
});

describe("biome definitions", () => {
    it("gives every biome a distinct background colour", () => {
        const colours = BIOME_IDS.map((id) => BIOMES[id].backgroundColor);
        expect(new Set(colours).size).toBe(BIOME_IDS.length);
    });

    it("gives every biome a non-empty enemy pool of known creatures", () => {
        BIOME_IDS.forEach((id) => {
            expect(BIOMES[id].enemies.length).toBeGreaterThan(0);
            expect(new Set(BIOMES[id].enemies).size).toBe(BIOMES[id].enemies.length);
        });
    });

    it("keeps the miniboss drawable from the biome's own pool", () => {
        // The miniboss is promoted from this.enemy_pool, so an empty pool would
        // leave the area with no miniboss to clear rather than just the wrong one.
        BIOME_IDS.forEach((id) => expect(BIOMES[id].enemies).not.toHaveLength(0));
    });

    it("resolves a known id, and falls back to the default for anything else", () => {
        expect(resolveBiome("tundra").id).toBe("tundra");
        expect(resolveBiome(undefined).id).toBe(DEFAULT_BIOME);
        expect(resolveBiome("swamp" as never).id).toBe(DEFAULT_BIOME);
    });
});

describe("BiomeScene.init", () => {
    it("seeds the scene from the requested biome", () => {
        const { scene } = makeScene();

        scene.init({ type: "Warrior", biome: "tundra" });

        expect(scene.biome).toBe(BIOMES.tundra);
    });

    it("falls back to the default biome when none is given", () => {
        const { scene } = makeScene();

        scene.init({ type: "Warrior" });

        expect(scene.biome).toBe(BIOMES[DEFAULT_BIOME]);
    });
});

describe("BiomeScene.buildSpawnGrid", () => {
    // Reads the tilemap into the pure walkability grid. The fake map is 4x1:
    // start | shoreline (water, walkable) | land | tree (collides). Tiles are
    // 16px art at the biome's 2x scale, so 32 world px each.
    const WORLD_TILE = 32;

    type TileLike = { properties: object; collides: boolean } | null;

    function makeGridScene() {
        const { scene } = makeScene();
        const terrain: TileLike[] = [
            { properties: {}, collides: false },
            { properties: { water: true }, collides: false },
            { properties: {}, collides: false },
            { properties: {}, collides: false },
        ];
        const structure: TileLike[] = [null, null, null, { properties: {}, collides: true }];
        const collisionLayer = (row: TileLike[]) => ({ layer: { data: [row] } });

        const gridScene = scene as unknown as SceneUnderTest & {
            map: {
                width: number;
                height: number;
                tileWidth: number;
                tileHeight: number;
                layers: Array<{ data: TileLike[][] }>;
            };
            buildSpawnGrid(start: { x: number; y: number }): {
                spawnable: Uint8Array;
                tileWidth: number;
            };
        };
        gridScene.map = {
            width: 4,
            height: 1,
            tileWidth: 16,
            tileHeight: 16,
            layers: [{ data: [terrain] }, { data: [structure] }],
        };
        gridScene.collision_layers = [collisionLayer(terrain), collisionLayer(structure)];
        return gridScene;
    }

    it("keeps reachable land and drops shoreline water and solid tiles", () => {
        const scene = makeGridScene();

        const grid = scene.buildSpawnGrid({ x: WORLD_TILE / 2, y: WORLD_TILE / 2 });

        expect([...grid.spawnable]).toEqual([1, 0, 1, 0]);
    });

    it("sizes tiles in world px, applying the biome's render scale", () => {
        const scene = makeGridScene();

        expect(scene.buildSpawnGrid({ x: 0, y: 0 }).tileWidth).toBe(WORLD_TILE);
    });

    it("floods from the tile under the player's start position", () => {
        const scene = makeGridScene();

        // Starting on the solid tree tile reaches nothing.
        const grid = scene.buildSpawnGrid({ x: WORLD_TILE * 3 + 1, y: 1 });

        expect([...grid.spawnable]).toEqual([0, 0, 0, 0]);
    });
});

describe("BiomeScene.findPlayerStart", () => {
    // The map's `spawn` object layer carries a `player-start` point, in
    // unscaled map pixels; the scene scales it to world px.
    type Marker = { name: string; x?: number; y?: number };

    function makeStartScene(marker: Marker | null, solid = false) {
        const { scene } = makeScene();
        const startScene = scene as unknown as SceneUnderTest & {
            map: { findObject: ReturnType<typeof vi.fn> };
            findPlayerStart(): { x: number; y: number } | null;
        };
        startScene.map = {
            tileWidth: 16,
            tileHeight: 16,
            findObject: vi.fn((layer: string, test: (object: Marker) => boolean) =>
                layer === "spawn" && marker && test(marker) ? marker : null
            ),
        };
        startScene.collision_layers = [{ getTileAtWorldXY: vi.fn(() => ({ collides: solid })) }];
        return startScene;
    }

    it("returns the marker scaled to world px", () => {
        const scene = makeStartScene({ name: "player-start", x: 168, y: 248 });

        expect(scene.findPlayerStart()).toEqual({ x: 336, y: 496 });
    });

    it("returns null when the map has no start marker", () => {
        expect(makeStartScene(null).findPlayerStart()).toBeNull();
        expect(makeStartScene({ name: "something-else", x: 1, y: 1 }).findPlayerStart()).toBeNull();
    });

    it("returns null when the marker sits on a solid tile", () => {
        const scene = makeStartScene({ name: "player-start", x: 168, y: 248 }, true);

        expect(scene.findPlayerStart()).toBeNull();
    });
});

describe("BiomeScene town exit", () => {
    // The entrance gateway's opening is a `town-exit` POI. Walking into it opens
    // the same return-to-town confirmation as the HUD button, once per entry.
    type Rect = { x: number; y: number; width: number; height: number };
    type PoiObject = { name: string; x: number; y: number; width: number; height: number };

    function makeExitScene(objects: PoiObject[] | null) {
        const { scene } = makeScene();
        const exitScene = scene as unknown as SceneUnderTest & {
            map: {
                tileWidth: number;
                tileHeight: number;
                getObjectLayer: ReturnType<typeof vi.fn>;
            };
            exit_zones: Rect[];
            in_exit: boolean;
            readExitZones(): Rect[];
            updateExitZone(): void;
        };
        exitScene.map = {
            tileWidth: 16,
            tileHeight: 16,
            getObjectLayer: vi.fn((name: string) =>
                name === "POI" && objects ? { objects } : null
            ),
        };
        exitScene.in_exit = false;
        // The zone is tested against the player's feet: y + height / 2.
        exitScene.player = { ...exitScene.player, alive: true, x: 500, y: 500, height: 30 };
        const moveTo = (feet: { x: number; y: number }) => {
            exitScene.player.x = feet.x;
            exitScene.player.y = feet.y - 15;
        };
        return { scene: exitScene, moveTo };
    }

    const GATE = { name: "town-exit", x: 144, y: 0, width: 48, height: 32 };
    // The zone spans x 288-384, y 0-64 in world px.
    const IN_GATE = { x: 330, y: 50 };
    const AWAY = { x: 330, y: 300 };

    beforeEach(() => {
        vi.spyOn(store, "dispatch");
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    const confirmCalls = () =>
        vi
            .mocked(store.dispatch)
            .mock.calls.filter(
                ([action]) =>
                    (action as { type?: string; payload?: { menu?: string } }).payload?.menu ===
                    "confirmReturn"
            );

    it("reads town-exit rects off the POI layer, scaled to world px", () => {
        const { scene } = makeExitScene([GATE, { ...GATE, name: "other" }]);

        const zones = scene.readExitZones();

        expect(zones).toHaveLength(1);
        expect(zones[0]).toMatchObject({ x: 288, y: 0, width: 96, height: 64 });
    });

    it("has no exit zones when the map carries no POI layer", () => {
        expect(makeExitScene(null).scene.readExitZones()).toEqual([]);
    });

    it("opens the return confirmation once on entering the gateway", () => {
        const { scene, moveTo } = makeExitScene([GATE]);
        scene.exit_zones = scene.readExitZones();

        scene.updateExitZone();
        expect(confirmCalls()).toHaveLength(0);

        moveTo(IN_GATE);
        scene.updateExitZone();
        scene.updateExitZone();
        expect(confirmCalls()).toHaveLength(1);
    });

    it("re-arms only after the player leaves the gateway", () => {
        const { scene, moveTo } = makeExitScene([GATE]);
        scene.exit_zones = scene.readExitZones();

        moveTo(IN_GATE);
        scene.updateExitZone();
        moveTo(AWAY);
        scene.updateExitZone();
        moveTo(IN_GATE);
        scene.updateExitZone();

        expect(confirmCalls()).toHaveLength(2);
    });

    it("ignores a head under the beam while the feet are still outside", () => {
        const { scene, moveTo } = makeExitScene([GATE]);
        scene.exit_zones = scene.readExitZones();

        // Middle of the body inside the zone, feet 15px lower and outside it.
        moveTo({ x: 330, y: 70 });
        scene.updateExitZone();

        expect(confirmCalls()).toHaveLength(0);
    });

    it("does nothing once the player is dead", () => {
        const { scene, moveTo } = makeExitScene([GATE]);
        scene.exit_zones = scene.readExitZones();
        scene.player.alive = false;

        moveTo(IN_GATE);
        scene.updateExitZone();

        expect(confirmCalls()).toHaveLength(0);
    });
});

describe("BiomeScene.findPoiStart (God-mode cave start)", () => {
    interface PoiStartScene {
        biome: (typeof BIOMES)["forest"];
        map: { tileHeight: number; findObject: ReturnType<typeof vi.fn> };
        isOpenAt: ReturnType<typeof vi.fn>;
        findPoiStart(name: string | undefined): { x: number; y: number } | null;
    }
    const zone = { name: "dungeon-entrance", x: 64, y: 80, width: 48, height: 16 };
    const makePoiScene = (open = true) => {
        const scene = Object.create(BiomeScene.prototype) as PoiStartScene;
        scene.biome = BIOMES.forest;
        scene.map = {
            tileHeight: 16,
            findObject: vi.fn((layer: string, match: (o: typeof zone) => boolean) =>
                layer === "POI" && match(zone) ? zone : null
            ),
        };
        scene.isOpenAt = vi.fn(() => open);
        return scene;
    };

    it("stands the player one tile below the zone's centre, in world px", () => {
        // x: (64 + 24) * 2; y: (80 + 16 + 8) * 2
        expect(makePoiScene().findPoiStart("dungeon-entrance")).toEqual({ x: 176, y: 208 });
    });

    it("falls back (null) without a name, an unknown zone or a solid spot", () => {
        expect(makePoiScene().findPoiStart(undefined)).toBeNull();
        expect(makePoiScene().findPoiStart("nowhere")).toBeNull();
        expect(makePoiScene(false).findPoiStart("dungeon-entrance")).toBeNull();
    });
});

describe("BiomeScene anchor packs (#1096)", () => {
    // Members are placed at random spots in a small disc and dropped after a
    // few overlapping tries; with Math.random that loses one about 3% of runs
    // (more with a 3x miniboss). A fixed seed makes every placement repeatable.
    beforeEach(() => {
        let state = 42; // Park–Miller.
        vi.spyOn(Math, "random").mockImplementation(() => {
            state = (state * 16807) % 2147483647;
            return (state - 1) / 2147483646;
        });
    });

    const openGrid = (): WalkabilityGrid => ({
        width: 40,
        height: 40,
        tileWidth: 32,
        tileHeight: 32,
        spawnable: new Uint8Array(40 * 40).fill(1),
    });
    // One anchor at map px (320, 320): world px (640, 640) at the biomes' 2x.
    const anchorScene = (props: { name: string; value: unknown }[] = []) => {
        // Members are scattered with Math.random and dropped after a few
        // overlapping tries, so pin it: a 3× miniboss can crowd out a member.
        let seed = 0x1101;
        vi.spyOn(Math, "random").mockImplementation(() => {
            seed = (seed * 1664525 + 1013904223) >>> 0;
            return seed / 2 ** 32;
        });
        const { scene } = makeScene({ spawn_grid: openGrid() });
        scene.map.getObjectLayer = vi.fn(() => ({
            objects: [
                {
                    id: 7,
                    name: "anchor",
                    x: 320,
                    y: 320,
                    properties: [
                        { name: "species", value: "satyr" },
                        { name: "count", value: 3 },
                        ...props,
                    ],
                },
            ],
        }));
        scene.textures = { getFrame: vi.fn(() => ({ width: 24, height: 32 })) };
        // Sight: half the 600×800 view's diagonal at 2x zoom, + the 64 px margin.
        Object.assign(scene, {
            scale: { width: 600, height: 800 },
            cameras: { main: { zoom: 2 } },
        });
        let n = 0;
        const enemy = (at: { x: number; y: number }, miniboss = false) => ({
            id: n++,
            miniboss,
            x: at.x,
            y: at.y,
            despawn: vi.fn(),
        });
        scene.spawnEnemy = vi.fn((_id, at) => enemy(at));
        scene.spawnMiniboss = vi.fn((_id, at) => enemy(at, true));
        scene.startArea();
        return scene;
    };
    // Sight 314 + the POI's default 10 tiles × 16 px × 2 = 634 px from (640, 640).
    const REACH = 314 + 320;

    it("reads the map's anchors on area entry and spawns the pack before the POI is in view", () => {
        const scene = anchorScene();
        scene.player = { ...scene.player, x: 640, y: 640 - REACH - 1 };
        scene.anchor_packs!.update();
        expect(scene.spawnEnemy).not.toHaveBeenCalled();

        scene.player = { ...scene.player, x: 640, y: 640 - REACH };
        scene.anchor_packs!.update();
        scene.anchor_packs!.update();

        expect(scene.spawnEnemy).toHaveBeenCalledTimes(3);
        for (const [id, at, difficulty] of scene.spawnEnemy.mock.calls) {
            expect(id).toBe("satyr");
            expect(Math.hypot(at.x - 640, at.y - 640)).toBeLessThan(100);
            expect(difficulty).toBe(scene.difficultyAt({ x: 640, y: 640 }));
        }
    });

    it("despawns members left behind out of the live cap, and respawns them on return", () => {
        const scene = anchorScene();
        scene.player = { ...scene.player, x: 640, y: 640 };
        scene.anchor_packs!.update();
        const director = scene.director as unknown as SpawnDirector<never>;
        expect(director.regularsAlive).toBe(0);
        const members = scene.spawnEnemy.mock.results.map(
            (r) => r.value as { despawn: () => void }
        );

        scene.player = { ...scene.player, x: 5000, y: 5000 };
        director.update(DESPAWN_DELAY_MS);
        for (const m of members) expect(m.despawn).toHaveBeenCalledTimes(1);
        scene.anchor_packs!.update();

        scene.player = { ...scene.player, x: 640, y: 640 };
        scene.anchor_packs!.update();
        expect(scene.spawnEnemy).toHaveBeenCalledTimes(6);
    });

    it("spawns a boosted member as a miniboss, with its roar", () => {
        const scene = anchorScene([{ name: "minibossBoost", value: 1 }]);
        scene.player = { ...scene.player, x: 640, y: 640 };
        scene.anchor_packs!.update();

        expect(scene.spawnMiniboss).toHaveBeenCalledTimes(1);
        expect(scene.spawnEnemy).toHaveBeenCalledTimes(2);
        expect(scene.events.emit).toHaveBeenCalledWith(
            "miniboss:spawned",
            expect.objectContaining({ miniboss: true })
        );
    });

    it("clears the anchor once every member dies, and not on other deaths", () => {
        const scene = anchorScene([{ name: "count", value: 1 }]);
        scene.player = { ...scene.player, x: 640, y: 640 };
        scene.anchor_packs!.update();
        const [member] = scene.spawnEnemy.mock.results.map((r) => r.value as object);

        scene.onEnemyDead({});
        expect(scene.events.emit).not.toHaveBeenCalledWith("anchor:cleared", expect.anything());
        scene.onEnemyDead(member!);
        expect(scene.events.emit).toHaveBeenCalledWith(
            "anchor:cleared",
            expect.objectContaining({ id: 7 })
        );
    });

    it("spawns nothing once the game is over", () => {
        const scene = anchorScene();
        scene.player = { ...scene.player, x: 640, y: 640 };
        scene.gameOver();
        scene.anchor_packs!.update();
        expect(scene.spawnEnemy).not.toHaveBeenCalled();
    });
});

describe("BiomeScene.findLevelStart (God-mode Go to Area Lv, #1152)", () => {
    interface LevelStartScene {
        biome: (typeof BIOMES)["forest"];
        spawn_grid: WalkabilityGrid;
        player_start: { x: number; y: number };
        max_spawn_distance: number;
        findLevelStart(): { x: number; y: number } | null;
    }
    // A 10x1 row of 10 px tiles, all spawnable; start at the first centre.
    const makeLevelScene = () => {
        const scene = Object.create(BiomeScene.prototype) as LevelStartScene;
        scene.biome = BIOMES.forest;
        scene.spawn_grid = {
            width: 10,
            height: 1,
            tileWidth: 10,
            tileHeight: 10,
            spawnable: new Uint8Array(10).fill(1),
        };
        scene.player_start = { x: 5, y: 5 };
        scene.max_spawn_distance = 90;
        return scene;
    };
    // The file stubs dispatch, so the pending request is served by getState.
    const pending = (goTo: { biome: string; areaLevel: number } | null) => {
        const real = store.getState();
        vi.spyOn(store, "getState").mockReturnValue({
            ...real,
            runtime: { ...real.runtime!, goTo: goTo as never },
        });
    };

    it("stands the player where the band reaches the level, and consumes the request", () => {
        // Forest Lv 1-20: Lv 1 + 19 × (60/90) ≈ Lv 13.7 sits at 60 px, the tile centred at 65.
        pending({ biome: "forest", areaLevel: 14 });
        const start = makeLevelScene().findLevelStart();
        expect(start).toEqual({ x: 65, y: 5 });
        expect(store.dispatch).toHaveBeenCalledWith(
            expect.objectContaining({ type: "runtime/setGoTo", payload: null })
        );
    });

    it("is null with no request, at the entrance, or for another biome", () => {
        pending(null);
        expect(makeLevelScene().findLevelStart()).toBeNull();
        pending({ biome: "forest", areaLevel: 1 });
        expect(makeLevelScene().findLevelStart()).toBeNull();
        pending({ biome: "desert", areaLevel: 20 });
        expect(makeLevelScene().findLevelStart()).toBeNull();
    });
});
