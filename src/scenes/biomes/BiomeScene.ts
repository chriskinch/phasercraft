import { DEPTH_GROUP, type DepthGroup } from "@config/depth";
import { registerDropper } from "@store/dropLab";
import { dropAtPlayer } from "./dropLabDrops";
import HaulSatchel, { satchelSpot } from "./HaulSatchel";
import { setHaulWorld, type HaulWorld } from "@/lib/haulWorld";
import { dropHaul } from "@store/game/haul";
import { Scene, Input, GameObjects, Display, Scenes, Tilemaps, Geom } from "phaser";
import AssignClass from "@entities/Player/AssignClass";
import NavigationMap from "@helpers/pathfinding";
import { collisionRectangles } from "@helpers/collisionGeometry";
import AssignType from "@entities/Enemy/AssignType";
import { minibossRole, roleOf } from "@entities/Enemy/roles/roles";
import Miniboss, { MINIBOSS_SCALE } from "@entities/Enemy/Miniboss";
import BiomeBoss from "@entities/Enemy/BiomeBoss";
import BossArena from "./BossArena";
import {
    ARENA_RADIUS_TILES,
    BOSS_ARENA_POI,
    BOSS_LEVEL,
    bossDifficulty,
    findArena,
    openGroundShare,
    type Point,
} from "@/lib/biomeBoss";
import { setBossHost } from "@/lib/bossPresence";
import type Enemy from "@entities/Enemy/Enemy";
import type Minion from "@entities/Minion/Minion";
import type { MinionHost, MinionSpawnOptions } from "@entities/Enemy/abilities/types";
import UI, { HUD_ROW_Y } from "@entities/UI/HUD";
import { getHudInsets } from "@helpers/safeArea";
import Allies from "@entities/Minion/Allies";
import { playerAugments } from "@helpers/playerAugments";
import MinibossRoar from "@entities/UI/MinibossRoar";
import Minimap from "@entities/UI/Minimap";
import enemyTypes from "@config/enemies";
import type { EnemyType } from "@/types/game";
import {
    CLUSTER_BASE_RADIUS,
    MINIBOSS_PINNED_LOOT,
    promoteToMiniboss,
    resolveAreaTuning,
    withTreasure,
} from "@config/area";
import { boostLootTable } from "@/lib/lootRarity";
import { distanceFraction, maxSpawnableDistance, nearestAtDistance } from "@helpers/difficulty";
import {
    areaLevel,
    fractionForLevel,
    lootDifficulty,
    statMultiplierForLevel,
} from "@helpers/levelBands";
import { registerRetuneScene, type RetuneScene } from "@store/retuneLab";
import { recordPlaytestDeath, setGoTo } from "@store/runtimeReducer";
import { speciesWeights, weightedPick } from "@helpers/speciesWeighting";
import { readSettings } from "@services/settingsStorage";
import { resolveBiome, type BiomeDefinition, type BiomeId } from "./biomes";
import SpawnDirector, { type SpawnHost } from "./SpawnDirector";
import SpawnDebugOverlay from "./SpawnDebugOverlay";
import MinibossChanceReadout from "./MinibossChanceReadout";
import AnchorPacks, { readAnchors, type AnchorPack, type PackMember } from "./anchorPacks";
import { clusterRadius, sampleInDisc } from "@helpers/spawnConfig";
import { buildWalkability, isFootprintSpawnable, type WalkabilityGrid } from "@helpers/walkability";
import {
    SHORE_ART_SIZE,
    SHORE_CELL,
    SHORE_OFFSET,
    shoreGrid,
    type ShoreGrid,
} from "@helpers/shoreCollision";
import { quadrantGrid } from "@helpers/quadrantCollision";
import { addBanner } from "@scenes/pixelFonts";
import { findDebugSpawnPoint } from "./debugSpawnPoint";
import { installCombatLab, type LabScene } from "@/lab/combatLab";
import { newPackId } from "@entities/Enemy/packs";
import { pixelFontSize } from "@config/fonts";
import { spriteScale } from "@config/creatureSize";

import {
    toggleHUD,
    setCurrentArea,
    clearTravelRequest,
    clearBossTripRequest,
    clearDebugSpawnRequest,
    toggleUi,
    type DebugSpawnRequest,
    reachLandmark,
} from "@store/gameReducer";
import mapStateToData from "@helpers/mapStateToData";
import store from "@store";

import type { EnemyConfig, EnemyOptions } from "@/types/game";
import type Player from "@entities/Player/Player";
import type { GameSceneConfig } from "@/scenes/SelectScene";
import type { PlayerType } from "@entities/Player/AssignClass";
import { throwError } from "rxjs";
import { addSafeZone } from "@/scenes/safeZone";
import { sortCharacter } from "@helpers/worldDepth";
import WorldPropDepth from "@scenes/WorldPropDepth";
import ChestField, { chestGrid } from "./ChestField";
import type { ChestBase } from "@entities/Chest/Chest";
import { readChests } from "@/lib/chestLoot";

function sortEnemyOnFeet(enemy: GameObjects.GameObject): void {
    if (enemy.active) sortCharacter(enemy as Enemy);
}

// Summoned minions and split children (#628) land this far (world px) from
// their parent, at most; tries this many points before standing on the parent.
const MINION_SPAWN_RADIUS = 40;
const MINION_SPAWN_ATTEMPTS = 6;
// The minimap frame's top, below the top safe-area inset: just under the coin
// purse, which is centred on HUD_ROW_Y.
const MINIMAP_TOP = HUD_ROW_Y + 16;

// How many times over a regular creature is drawn (`scale` in config/enemies/).
function speciesScale(id: EnemyType): number {
    return (enemyTypes[id] as EnemyConfig).scale ?? 1;
}

export default class BiomeScene extends Scene implements MinionHost {
    public navigation?: NavigationMap;
    private global_tick: number = 42;
    private global_attack_speed: number = 1;
    private global_attack_delay: number = 250;
    private global_game_width!: number;
    private global_game_height!: number;
    private zone!: Phaser.GameObjects.Zone;
    // Unregisters the God-mode drop tool (#1163); called from shutdown().
    private release_drop_lab?: () => void;
    // Detaches the safe zone's resize/inset listeners; called from shutdown().
    private release_safe_zone?: () => void;
    public player!: PlayerType;
    public enemies!: Phaser.GameObjects.Group;
    public active_enemies!: Phaser.GameObjects.Group;
    // The player's minions (#731). Inert until something summons one; released
    // in shutdown().
    public allies?: Allies;
    // Removes window.__combatLab (installed in create() with God mode on).
    private release_combat_lab?: () => void;
    public constructs?: GameObjects.Group;
    // Written by Enemy.select()/deselect(), read by Player. Per-run: cleared in
    // shutdown() because the scene instance is reused (#768).
    public selected: Enemy | null | undefined;
    private game_over: boolean = false;
    private enemy_pool!: EnemyType[];
    private biome!: BiomeDefinition;
    private area_cleared: boolean = false;
    // Populates the area and rolls for the miniboss; rebuilt each run by
    // startArea(). Ticked by `spawn_timer`, a pause-aware scene timer released
    // on game over and shutdown.
    private director!: SpawnDirector<Enemy, EnemyType>;
    private spawn_timer?: Phaser.Time.TimerEvent;
    // POI anchor packs (#1096), rebuilt with the director each area entry, so
    // a cleared pack stays cleared for the run and returns on the next one.
    private anchor_packs?: AnchorPacks<Enemy, EnemyType>;
    // Debug-only drawing of the director's state; absent unless Debug mode and
    // its spawn overlay toggle are both on. Rebuilt per area, released on shutdown.
    private spawn_overlay?: SpawnDebugOverlay<Enemy>;
    // Debug-only miniboss odds readout; same lifecycle as the spawn overlay.
    private miniboss_readout?: MinibossChanceReadout;
    public depth_group: DepthGroup = { ...DEPTH_GROUP };
    private area_cleared_ui!: Phaser.GameObjects.Container;
    private config!: GameSceneConfig;
    private cursors!: Phaser.Types.Input.Keyboard.CursorKeys & { esc?: Phaser.Input.Keyboard.Key };
    private area_cleared_timer: Phaser.Time.TimerEvent | undefined;
    // Store subscription bridging the React return-to-town confirmation to this
    // scene; released in shutdown() per the lifecycle convention.
    private travel_subscription?: () => void;
    // Store subscription for the God-mode spawn picker (#623); released in
    // shutdown() alongside the travel subscription.
    private debug_spawn_subscription?: () => void;
    private UI!: UI;
    // Fog-of-war minimap under the coin purse; rebuilt per create(), released
    // (and its reveals saved to the store) in shutdown().
    private minimap?: Minimap;
    // The death haul's satchel (#1164) and this scene's side of its test seam.
    private satchel?: HaulSatchel;
    private haul_world?: HaulWorld;
    // Where this trip put the player down; the satchel keeps off it (#1164).
    private arrival_point?: { x: number; y: number };
    // The biome tilemap and the layers the player collides with. Both are
    // rebuilt on every create(); the colliders are released in shutdown().
    private map!: Phaser.Tilemaps.Tilemap;
    private collision_layers: Phaser.Tilemaps.TilemapLayer[] = [];
    private map_colliders: Phaser.Physics.Arcade.Collider[] = [];
    // Hidden collision layer blocking the water side of shoreline tiles, which
    // the whole-tile terrain collision leaves walkable. See buildShore().
    private shore?: Phaser.Tilemaps.TilemapLayer;
    // The same for cliff edges, from their `solidCorners` masks. See buildCliffEdges().
    private cliff_edges?: Phaser.Tilemaps.TilemapLayer;
    // Hidden solid cells under this run's chest bases (createChests).
    private chest_blocks?: Phaser.Tilemaps.TilemapLayer;
    // Enemies bump off each other. One collider for the whole group, set up
    // per area; enemies used to add a fresh one each as they spawned.
    private enemy_collider?: Phaser.Physics.Arcade.Collider;
    private prop_layers: Tilemaps.TilemapLayer[] = [];
    private prop_depth?: WorldPropDepth;
    // Tiles an enemy may spawn on: pure land the player can reach on foot.
    // Rebuilt in create() once the player's start is known.
    public spawn_grid!: WalkabilityGrid;
    // Where the player entered the area, and how far from it the furthest
    // spawnable tile is: the ends of the distance difficulty ramp (#596).
    public player_start!: { x: number; y: number };
    public max_spawn_distance = 0;
    // The map's `town-exit` POIs (the entrance gateway's opening), in world px,
    // and the one the player is standing in, if any. As in the town, the
    // interaction fires once on entry and re-arms only once the player leaves,
    // so cancelling the confirmation while still in the gateway does not
    // re-open it straight away. Plain geometry: nothing to release.
    private exit_zones: Geom.Rectangle[] = [];
    // POI footprints (`landmark` zones) not yet reached this run (#1165).
    private landmarks: { poi: string; zone: Geom.Rectangle }[] = [];
    private in_exit: boolean = false;
    // This run's chests (#1097), from the map's `POI` layer.
    private chests?: ChestField;
    // The biome boss's arena (#1156), boss and all, rebuilt each entry.
    private boss_arena?: BossArena;
    // Store subscription for the Progression tool "Go to <biome> boss".
    private boss_trip_subscription?: () => void;

    constructor() {
        super({ key: "BiomeScene" });
    }

    init(config: GameSceneConfig): void {
        this.config = config;
        // An unknown or absent id falls back to the default biome rather than
        // throwing — a bad id should still drop the player somewhere playable.
        this.biome = resolveBiome(config?.biome);
    }

    /**
     * Pulls in this biome's map if it is not already cached. Deliberately not
     * part of LoadScene's boot payload: the three maps are ~1MB of JSON each and
     * parsing builds a Tile object per (non-empty) tile, so loading all three up
     * front delayed the main menu by seconds for a player who might never leave
     * town. Phaser waits for the scene loader between preload() and create(),
     * and the cache check makes re-entry free.
     */
    preload(): void {
        const { key } = this.biome.map;
        if (this.cache.tilemap.exists(key)) return;

        // Same loader root as LoadScene, so a non-root deployment base resolves
        // the same way for both.
        this.load.setPath("graphics");
        this.load.tilemapTiledJSON(key, `tilesets/biomes/${key}.tmj`);
    }

    create(): void {
        // Scene instances are reused across scene.start(), so field
        // initializers do not re-run — reset per-run state here. startArea()
        // builds a fresh spawn director too, which is what makes re-entering an
        // area restart its exploration count and drop an un-killed miniboss.
        this.enemy_pool = this.biome.enemies;
        this.area_cleared = false;
        this.game_over = false;

        // Per-scene camera override, so the global backgroundColor in
        // PhaserGame.tsx (and therefore the town) is left alone.
        this.cameras.main.setBackgroundColor(this.biome.backgroundColor);

        const scene_padding = 40;
        this.global_game_width = this.scale.width;
        this.global_game_height = this.scale.height;
        // Layout zone for the HUD: kept clear of the notch/home indicator and
        // re-fitted (with the HUD re-aligned) on resize or inset changes.
        const safe_zone = addSafeZone(this, scene_padding, () => {
            this.UI.layout();
            this.layoutMinimap();
            if (this.area_cleared_ui) Display.Align.In.Center(this.area_cleared_ui, this.zone);
            this.miniboss_readout?.layout(this.zone);
        });
        this.zone = safe_zone.zone;
        this.release_safe_zone = safe_zone.release;

        // Only the biome scenes get the return-to-town button — the town has
        // nowhere to teleport back to.
        this.UI = new UI(this, { showReturnToTown: true });

        // The confirmation dialog writes a travel request into the store; act on
        // it once and clear it so a stale request cannot fire on re-entry.
        this.travel_subscription = mapStateToData("travelRequest", (destination) => {
            if (destination === "town") {
                store.dispatch(clearTravelRequest());
                this.returnToTown();
                return;
            }
            // God-mode Go to Area Lv (#1152) from inside a biome: re-enter
            // the chosen biome, where create() reads the pending goTo.
            const goTo = store.getState().runtime?.goTo;
            if (goTo && destination === goTo.biome) {
                store.dispatch(clearTravelRequest());
                store.dispatch(setCurrentArea(goTo.biome));
                this.scene.start("BiomeScene", { ...this.config, biome: goTo.biome });
            }
        });

        this.input.on(
            "pointerdown",
            (pointer: Phaser.Input.Pointer, gameObject: Phaser.GameObjects.GameObject[]) => {
                // Only trigger this if there are no other game objects in the way.
                if (gameObject.length === 0) {
                    if (this.player.casting.consumeTargetTap()) return;
                    this.events.emit("pointerdown:game", this, this.input.activePointer);
                }
            }
        );
        this.input.on("pointermove", () => {
            this.events.emit("pointermove:game", this, this.input.activePointer);
        });
        this.input.on("pointerup", () => {
            this.events.emit("pointerup:game", this);
        });

        if (!this.config.type) throw Error("Player type is not defined");

        // The map comes first: it sets the world bounds the player is clamped
        // to, and its collision data decides where the player can legally start.
        this.createBiomeEnvironment();

        const spawn = this.findPlayerStart() ?? this.findOpenSpawn();
        this.spawn_grid = this.buildSpawnGrid(spawn);
        this.player_start = { x: spawn.x, y: spawn.y };
        this.max_spawn_distance = maxSpawnableDistance(this.spawn_grid, spawn);
        // A God-mode start (Go to Area Lv, or a POI) only moves the player:
        // difficulty, spawning and exploration still measure from the map's
        // own start.
        const arrival = this.findLevelStart() ?? this.findPoiStart(this.config.poi) ?? spawn;
        this.arrival_point = { x: arrival.x, y: arrival.y };
        this.player = new AssignClass(this.config.type, {
            scene: this,
            x: arrival.x,
            y: arrival.y,
        }) as PlayerType;
        this.exit_zones = this.readExitZones();
        this.landmarks = this.readLandmarks();
        this.in_exit = false;

        this.enemies = this.add.group();
        this.enemies.runChildUpdate = true;
        this.active_enemies = this.add.group();

        // Collide the map with the player *and* the enemy group, then lock the
        // camera to the player so the area can be wandered the way the town is.
        // The groups have to exist first: an Arcade group collider covers
        // members added later, but only if the group is registered up front.
        this.setupMapCollisions();
        this.enemy_collider = this.physics.add.collider(this.active_enemies, this.active_enemies);
        this.constructs = this.add.group();
        this.allies = new Allies({
            scene: this,
            player: () => this.player.hero,
            enemies: () => this.active_enemies,
            augments: playerAugments,
            // The same layers that stop the player and enemies (setupMapCollisions).
            obstacles: () =>
                [...this.collision_layers, this.shore, this.cliff_edges, this.chest_blocks].filter(
                    (layer): layer is Phaser.Tilemaps.TilemapLayer => layer !== undefined
                ),
        });
        this.cameras.main.startFollow(this.player);
        this.createMinimap();
        this.createChests();
        this.createSatchel();
        this.createBossArena();

        this.setAreaClearedUI();
        this.startArea();

        // The Settings spawn picker (#623) writes a request into the store. Drop
        // any request left from before this area so entering it spawns nothing,
        // then act on each new one. Needs the player and spawn grid, so it comes
        // after both exist.
        this.boss_trip_subscription = mapStateToData(
            "bossTripRequest",
            (biome) => this.onBossTripRequest(biome as BiomeId | null),
            { init: false }
        );

        store.dispatch(clearDebugSpawnRequest());
        this.debug_spawn_subscription = mapStateToData(
            "debugSpawnRequest",
            (request) => this.onDebugSpawnRequest(request as DebugSpawnRequest | null),
            { init: false }
        );

        //this.cameras.main.startFollow(this.player hero);

        if (this.input.mouse) {
            (this.input.mouse as Phaser.Input.Mouse.MouseManager & { capture: boolean }).capture =
                true;
        }
        if (this.input.keyboard) {
            this.cursors = this.input.keyboard.createCursorKeys();
            this.cursors.esc = this.input.keyboard.addKey(Input.Keyboard.KeyCodes.ESC);
        }

        // this.physics.add.collider(this.player.hero, this); // Commented out - invalid collider

        this.events.once("player:dead", this.gameOver, this);

        // Combat lab (God mode): playtest tools for this fight; off in shutdown().
        this.release_combat_lab?.();
        this.release_combat_lab = installCombatLab(this as unknown as LabScene);

        // Phaser does not call shutdown() automatically — wire it to the
        // scene lifecycle event so cleanup runs on every scene transition.
        this.events.once(Scenes.Events.SHUTDOWN, this.shutdown, this);
        // God-mode test seam for the retune (#1153); harmless when unused.
        registerRetuneScene(this.retuneScene());
        // God-mode drop tool (#1163); only reachable through __progressionLab.
        this.release_drop_lab = registerDropper((kind) => dropAtPlayer(this, kind));

        // Resume physics if we load the scene post game over.
        this.physics.resume();
    }

    // Needs the player (the lab moves and kills it) and the minimap (its marker).
    private createSatchel(): void {
        this.satchel?.cleanup();
        this.satchel = new HaulSatchel(this, this.biome.id, this.depth_group.LOOT);
        this.haul_world = {
            player: () => ({ x: this.player.x, y: this.player.y }),
            moveTo: (point) => {
                // Never onto water or into a wall: the nearest open ground instead.
                const spot = this.nearestOpen(point, 8, 150) ?? point;
                (this.player.body as Phaser.Physics.Arcade.Body | null)?.reset(spot.x, spot.y);
                this.player.setPosition(spot.x, spot.y);
                return { x: this.player.x, y: this.player.y };
            },
            killPlayer: () => {
                if (this.player.alive && !this.game_over) this.events.emit("player:dead");
            },
            minimapHaulIcon: () => this.minimap?.haulIcon() ?? null,
        };
        setHaulWorld(this.haul_world);
    }

    // Needs the map (its terrain and POIs) and the safe zone it lays out in.
    private createMinimap(): void {
        this.minimap?.cleanup();
        const { scale, propLayers } = this.biome.map;
        this.minimap = new Minimap(this, {
            biome: this.biome.id,
            map: this.map,
            scale,
            terrainLayer: "terrain",
            pathLayer: "paths",
            propLayers,
        });
        this.minimap.setDepth(this.depth_group.UI);
        this.layoutMinimap();
    }

    // Right-aligned with the coin purse, just under it.
    private layoutMinimap(): void {
        if (!this.minimap || !this.zone) return;
        this.minimap.place(Display.Bounds.GetRight(this.zone), getHudInsets().top + MINIMAP_TOP);
    }

    /**
     * Builds the biome tilemap: every layer in the .tmj, in the order the
     * generator wrote them, scaled to match the town, with the world and camera
     * bounds sized to the result.
     */
    private createBiomeEnvironment(): void {
        const { key, tilesets, layers, scale, propLayers } = this.biome.map;

        // Empty cells parse to `null` rather than an index -1 Tile: most layers
        // are only a few percent filled, so this skips allocating hundreds of
        // thousands of blank Tiles. Every reader here already treats a missing
        // tile and an empty one alike (getTileAt* return null for both without
        // `nonNull`; Phaser's culling, collision and face code skip nulls).
        this.map = this.make.tilemap({ key, insertNull: true });

        // The first argument must match the tileset name inside the .tmj; the
        // second the image key LoadScene preloaded it under.
        const images = tilesets
            .map(({ name, image }) => this.map.addTilesetImage(name, image))
            .filter((tileset): tileset is Phaser.Tilemaps.Tileset => tileset !== null);

        if (images.length !== tilesets.length) {
            throw Error(`${this.biome.id}: tilesets failed to load for "${key}"`);
        }

        this.collision_layers = [];
        this.prop_layers = [];
        this.prop_depth?.cleanup();

        layers.forEach((name, index) => {
            const layer = this.map.createLayer(name, images);
            if (!layer) throw Error(`${this.biome.id}: layer "${name}" missing from "${key}"`);

            layer.setScale(scale);
            // Every tile layer sits below the characters, whose depth tracks
            // their y. Props that need to be *in front* are redrawn per-tile by
            // updatePropOverlays() rather than by lifting a whole layer.
            layer.setDepth(index - layers.length);

            if (propLayers.includes(name) && layer instanceof Tilemaps.TilemapLayer) {
                this.prop_layers.push(layer);
            }

            if (this.biome.map.collisionLayers.includes(name)) {
                // `createLayer` is typed as CPU-or-GPU layer; Arcade collision
                // only works with the CPU one, which is what we get since we
                // never pass `gpu: true`. Narrow rather than cast, so a future
                // switch to GPU layers fails loudly instead of silently
                // dropping collision.
                if (!(layer instanceof Tilemaps.TilemapLayer)) {
                    throw Error(`${this.biome.id}: layer "${name}" cannot carry collision`);
                }
                // Arcade collides against whole tiles; the generator only sets
                // `collides` on tiles whose art fills its cell (full water, tree
                // and conifer bases), so the padding stays imperceptible.
                layer.setCollisionByProperty({ collides: true });
                this.collision_layers.push(layer);
            }
        });

        this.prop_depth = new WorldPropDepth(
            this,
            this.prop_layers.map((layer) => ({
                layer,
            }))
        );
        this.buildShore();
        this.buildCliffEdges();

        const width = this.map.widthInPixels * scale;
        const height = this.map.heightInPixels * scale;
        this.physics.world.setBounds(0, 0, width, height);
        this.cameras.main.setBounds(0, 0, width, height);
    }

    /**
     * Arcade collides against whole tiles, so the terrain layer can only block
     * full water; shoreline tiles, which are part water, stayed walkable and let
     * characters wade up to a tile out into the lake. The generator tags each
     * shoreline tile with its `waterCorners` mask, and `shoreGrid` lays those
     * out as half-tile cells, offset a quarter tile so their edges fall where
     * the grass meets the rim. This builds that grid as an invisible tile layer.
     */
    private buildShore(): void {
        const terrain = this.map.getLayer("terrain");
        const { width, height } = this.map;
        const masks = new Array<number | undefined>(width * height);
        for (let y = 0; terrain && y < height; y++) {
            const row = terrain.data[y];
            if (!row) continue;
            for (let x = 0; x < width; x++) {
                const corners = (row[x]?.properties as { waterCorners?: unknown } | undefined)
                    ?.waterCorners;
                if (typeof corners === "number") masks[y * width + x] = corners;
            }
        }
        const grid = shoreGrid(width, height, masks);

        // Collision cells in the map's own tile units, then world px.
        const art = this.map.tileWidth / SHORE_ART_SIZE;
        this.shore = this.hiddenCollisionLayer(
            "shore",
            grid,
            SHORE_CELL * art,
            -SHORE_OFFSET * art * this.biome.map.scale
        );
    }

    /**
     * Cliff edge tiles (POIs, docs/map-poi.md) draw their outline part-way
     * across the cell, so they carry a `solidCorners` mask instead of
     * `collides`, and this blocks just those quadrants on a hidden half-tile
     * layer. Skipped when the map has none.
     */
    private buildCliffEdges(): void {
        const { width, height } = this.map;
        const masks = new Array<number | undefined>(width * height);
        let any = false;
        for (const layer of this.collision_layers) {
            for (let y = 0; y < height; y++) {
                const row = layer.layer.data[y];
                if (!row) continue;
                for (let x = 0; x < width; x++) {
                    const corners = (row[x]?.properties as { solidCorners?: unknown } | undefined)
                        ?.solidCorners;
                    if (typeof corners !== "number") continue;
                    masks[y * width + x] = (masks[y * width + x] ?? 0) | corners;
                    any = true;
                }
            }
        }
        if (!any) return;
        this.cliff_edges = this.hiddenCollisionLayer(
            "cliff edges",
            quadrantGrid(width, height, masks),
            this.map.tileWidth / 2,
            0
        );
    }

    /**
     * An invisible, colliding tile layer of `cell`-sized squares (map px) for
     * each blocked cell of `grid`, shifted by `offset` world px.
     */
    private hiddenCollisionLayer(
        name: string,
        grid: ShoreGrid,
        cell: number,
        offset: number
    ): Phaser.Tilemaps.TilemapLayer {
        // Built from a 2D index array (0 = blocked, -1 = open) with `insertNull`,
        // so only blocked cells get a Tile: a blank layer would allocate one per
        // cell (~361k on a 300x300 map), nearly all of them empty.
        const data: number[][] = [];
        for (let y = 0; y < grid.rows; y++) {
            const row = new Array<number>(grid.cols);
            for (let x = 0; x < grid.cols; x++) row[x] = grid.cells[y * grid.cols + x] ? 0 : -1;
            data.push(row);
        }
        const map = this.make.tilemap({
            data,
            tileWidth: cell,
            tileHeight: cell,
            insertNull: true,
        });
        // The layer is never drawn; any image will do as its tileset.
        const tileset = map.addTilesetImage(name, this.biome.map.tilesets[0]!.image, cell, cell);
        const layer = tileset ? map.createLayer(0, tileset, offset, offset) : null;
        if (!layer || !(layer instanceof Tilemaps.TilemapLayer)) {
            throw Error(`${this.biome.id}: could not build the ${name} collision layer`);
        }

        // Parse2DArray names its one layer "layer"; name it after what it blocks.
        layer.layer.name = name;
        layer.setScale(this.biome.map.scale).setVisible(false);
        layer.setCollision(0);
        return layer;
    }

    private sortCharactersByFeet(): void {
        sortCharacter(this.player);
        this.enemies.children.forEach(sortEnemyOnFeet);
        this.allies?.group?.children.forEach(sortEnemyOnFeet);
    }

    private updatePropOverlays(): void {
        if (!this.prop_depth) return;
        this.prop_depth.begin(this.player);
        this.prop_depth.add(this.player.hero);
        for (const child of this.enemies.children) {
            const enemy = child as Enemy;
            if (enemy.active) this.prop_depth.add(enemy.monster);
        }
        const minions = this.allies?.group?.children;
        if (minions) {
            for (const child of minions) {
                const minion = child as Minion;
                if (minion.active) this.prop_depth.add(minion.monster);
            }
        }
        this.prop_depth.end();
    }

    /**
     * One collider per collidable layer per body, rather than the town's
     * one-per-object approach: Arcade only tests the tiles under each body, so
     * this stays flat however large the map gets.
     *
     * Enemies collide with the map too — water and tree trunks stop them the
     * same way they stop the player. Registering the *group* means enemies
     * spawned later are covered without re-registering anything.
     */
    private setupMapCollisions(): void {
        if (!this.player.body) {
            console.warn("Player physics body not ready, cannot set up map collisions");
            return;
        }

        const layers = [...this.collision_layers, this.shore, this.cliff_edges].filter(
            (layer): layer is Phaser.Tilemaps.TilemapLayer => layer !== undefined
        );
        this.navigation = new NavigationMap(this.physics.world.bounds, collisionRectangles(layers));
        this.map_colliders = layers.flatMap((layer) => [
            this.physics.add.collider(this.player, layer),
            this.physics.add.collider(this.enemies, layer),
        ]);
    }

    /**
     * Reads the map into the spawn grid. `water` comes from the generator's
     * `water` tile property on any layer (shorelines included); `solid` is the
     * same `collides` flag the player is stopped by, so the flood fill walks
     * exactly where the player can. One pass over the map per area entry.
     */
    private buildSpawnGrid(start: { x: number; y: number }): WalkabilityGrid {
        const scale = this.biome.map.scale;
        const tile_w = this.map.tileWidth * scale;
        const tile_h = this.map.tileHeight * scale;
        const { width, height } = this.map;

        const water = new Array<boolean>(width * height).fill(false);
        const solid = new Array<boolean>(width * height).fill(false);

        // Straight off each layer's tile rows: this touches every tile of every
        // layer. Measured at roughly a third of what building the tilemap
        // itself costs, once per area entry.
        const mark = (
            layers: Phaser.Tilemaps.Tile[][][],
            out: boolean[],
            test: (tile: Phaser.Tilemaps.Tile) => boolean
        ) => {
            for (const data of layers) {
                for (let y = 0; y < height; y++) {
                    const row = data[y];
                    if (!row) continue;
                    for (let x = 0; x < width; x++) {
                        const tile = row[x];
                        if (tile && test(tile)) out[y * width + x] = true;
                    }
                }
            }
        };
        mark(
            this.map.layers.map((layer) => layer.data),
            water,
            (tile) => (tile.properties as { water?: unknown } | undefined)?.water === true
        );
        mark(
            this.collision_layers.map((layer) => layer.layer.data),
            solid,
            // A cliff edge tile is only part solid, but no spot to spawn on.
            (tile) =>
                tile.collides ||
                typeof (tile.properties as { solidCorners?: unknown } | undefined)?.solidCorners ===
                    "number"
        );

        return buildWalkability({
            width,
            height,
            tileWidth: tile_w,
            tileHeight: tile_h,
            water,
            solid,
            start: { x: Math.floor(start.x / tile_w), y: Math.floor(start.y / tile_h) },
        });
    }

    /** True when no collidable layer has a solid tile at this world position. */
    private isOpenAt(x: number, y: number): boolean {
        if (this.shore?.getTileAtWorldXY(x, y)?.collides) return false;
        if (this.cliff_edges?.getTileAtWorldXY(x, y)?.collides) return false;
        if (this.chest_blocks?.getTileAtWorldXY(x, y)?.collides) return false;
        return this.collision_layers.every((layer) => {
            const tile = layer.getTileAtWorldXY(x, y);
            return !tile?.collides;
        });
    }

    /**
     * The map's `town-exit` rectangles from its `POI` object layer, scaled to
     * world px. Tiled stores them in unscaled map pixels, like the start.
     */
    private readExitZones(): Geom.Rectangle[] {
        const layer = this.map.getObjectLayer("POI");
        if (!layer) return [];

        const scale = this.biome.map.scale;
        return layer.objects
            .filter((object) => object.name === "town-exit")
            .map(
                (object) =>
                    new Geom.Rectangle(
                        (object.x ?? 0) * scale,
                        (object.y ?? 0) * scale,
                        (object.width ?? 0) * scale,
                        (object.height ?? 0) * scale
                    )
            );
    }

    // The map's POI anchors (#1096) in world px. Anchor species are POI-only:
    // they are never in the biome's pool (`enemy_pool`).
    private readAnchorPacks(): AnchorPack<EnemyType>[] {
        const objects = this.map.getObjectLayer("POI")?.objects ?? [];
        return readAnchors(objects, {
            scale: this.biome.map.scale,
            tileSize: this.map.tileWidth,
            isSpecies: (id): id is EnemyType => id in enemyTypes,
        });
    }

    /**
     * Spawns a triggered anchor's pack around its centre, at the centre's
     * difficulty: each member on open land clear of the others, within a few
     * tries, else it is dropped. The pack keeps within the POI's reach, so it
     * is off screen like the POI itself. Each member goes to the director out
     * of its live cap: it despawns when left behind like any regular, and
     * `onDespawn` hands it back to its anchor. A boosted member comes on as a
     * miniboss, with its roar.
     */
    private spawnAnchorPack(
        anchor: AnchorPack<EnemyType>,
        members: PackMember<EnemyType>[],
        onDespawn: (enemy: Enemy) => void
    ): { enemy: Enemy; member: PackMember<EnemyType> }[] {
        if (this.game_over) return [];
        const difficulty = this.difficultyAt(anchor.centre);
        const spread = Math.min(clusterRadius(members.length, CLUSTER_BASE_RADIUS), anchor.radius);
        const placed: { x: number; y: number; width: number; height: number }[] = [];
        const spawned: { enemy: Enemy; member: PackMember<EnemyType> }[] = [];
        // One pack (#1175): members wake together. A respawn is a fresh pack.
        const pack = newPackId("anchor");
        for (const member of members) {
            const size = this.enemyFootprint(member.id, member.miniboss);
            for (let t = 0; t < MINION_SPAWN_ATTEMPTS; t++) {
                const point = sampleInDisc(anchor.centre, spread, Math.random);
                const rect = {
                    x: point.x - size.width / 2,
                    y: point.y - size.height / 2,
                    ...size,
                };
                const clear =
                    isFootprintSpawnable(this.spawn_grid, rect) &&
                    !placed.some(
                        (p) =>
                            rect.x < p.x + p.width &&
                            p.x < rect.x + rect.width &&
                            rect.y < p.y + p.height &&
                            p.y < rect.y + rect.height
                    );
                if (!clear) continue;
                placed.push(rect);
                let enemy: Enemy;
                if (member.miniboss) {
                    enemy = this.spawnMiniboss(member.id, point, difficulty);
                    this.events.emit("miniboss:spawned", enemy);
                } else {
                    enemy = this.spawnEnemy(member.id, point, difficulty);
                }
                enemy.pack = pack;
                this.director.adopt(enemy, size, difficulty, {
                    counted: false,
                    onDespawn: () => onDespawn(enemy),
                });
                spawned.push({ enemy, member });
                break;
            }
        }
        return spawned;
    }

    /**
     * This run's chests (#1097): every `chest` on the map's `POI` layer, plus
     * each `chest-spot` that rolls its bonus chest. They block the player and
     * enemies like the map does; opening one is ChestField's job.
     */
    private createChests(): void {
        const objects = this.map.getObjectLayer("POI")?.objects ?? [];
        const scale = this.biome.map.scale;
        const texture = this.biome.map.propsTextures[`${this.biome.id}_ [resources]`];
        if (!texture) return;
        this.chests = new ChestField({
            scene: this,
            placements: readChests(objects, scale),
            texture,
            tileSize: this.map.tileWidth * scale,
            player: () => this.player,
            collide: (bases) => this.blockChests(bases),
            difficultyAt: (point) => this.difficultyAt(point),
            pool: this.biome.enemies,
        });
    }

    /**
     * Makes the chests' base rows solid for the player and enemies: a hidden
     * tile layer, like the shore's, since Arcade never separates two
     * immovable bodies and the player's body is immovable.
     */
    private blockChests(bases: readonly ChestBase[]): Phaser.Physics.Arcade.Collider[] {
        const { width, height, tileWidth } = this.map;
        const tile = tileWidth * this.biome.map.scale;
        this.chest_blocks = this.hiddenCollisionLayer(
            "chests",
            chestGrid(bases, tile, width, height),
            tileWidth,
            0
        );
        return [
            this.physics.add.collider(this.player, this.chest_blocks),
            this.physics.add.collider(this.enemies, this.chest_blocks),
        ];
    }

    /**
     * Walking back out through the entrance gateway asks to return to town —
     * the same confirmation the HUD's return button opens, so what happens next
     * (the overlay pausing the scene, Return travelling, Cancel resuming) is
     * exactly that path. Fires on entering the zone only; see `in_exit`.
     */
    private updateExitZone(): void {
        if (!this.exit_zones.length || !this.player.alive || this.game_over) return;

        // On the feet, as `sortCharactersByFeet` does: whole-body bounds put the
        // player "in" the gateway as soon as their head passed under the beam.
        const feet_x = this.player.x;
        const feet_y = this.player.y + this.player.height / 2;
        const inside = this.exit_zones.some((zone) => zone.contains(feet_x, feet_y));

        if (inside === this.in_exit) return;
        this.in_exit = inside;
        if (inside) store.dispatch(toggleUi("confirmReturn"));
    }

    /** The map's `landmark` zones (one per POI, named by its `poi` property), in world px. */
    private readLandmarks(): { poi: string; zone: Geom.Rectangle }[] {
        const scale = this.biome.map.scale;
        return (this.map.getObjectLayer("POI")?.objects ?? [])
            .filter((object) => object.name === "landmark")
            .map((object) => ({
                poi: String(
                    (object.properties as { name: string; value: unknown }[] | undefined)?.find(
                        (p) => p.name === "poi"
                    )?.value ?? ""
                ),
                zone: new Geom.Rectangle(
                    (object.x ?? 0) * scale,
                    (object.y ?? 0) * scale,
                    (object.width ?? 0) * scale,
                    (object.height ?? 0) * scale
                ),
            }))
            .filter((landmark) => landmark.poi);
    }

    /** Reaching a POI's footprint counts for the quest board, once per run. */
    private updateLandmarks(): void {
        if (!this.landmarks.length || !this.player.alive || this.game_over) return;
        const feet_x = this.player.x;
        const feet_y = this.player.y + this.player.height / 2;
        const reached = this.landmarks.find((l) => l.zone.contains(feet_x, feet_y));
        if (!reached) return;
        this.landmarks = this.landmarks.filter((l) => l !== reached);
        store.dispatch(reachLandmark(this.biome.id, reached.poi));
    }

    /**
     * The map's authored start: the `player-start` point on its `spawn` object
     * layer, just inside the entrance gateway (see the generator's
     * `ENTRANCE`). Tiled stores it in unscaled map pixels. Null when the map
     * carries none, or it sits on something solid, so the caller can fall back
     * to `findOpenSpawn`.
     */
    private findPlayerStart(): { x: number; y: number } | null {
        const marker = this.map.findObject("spawn", (object) => object.name === "player-start");
        if (!marker || marker.x === undefined || marker.y === undefined) return null;

        const scale = this.biome.map.scale;
        const start = { x: marker.x * scale, y: marker.y * scale };
        return this.isOpenAt(start.x, start.y) ? start : null;
    }

    /**
     * God-mode Go to Area Lv (#1152): the walkable spot nearest the distance
     * where this biome reaches the requested area level. Consumes the request;
     * null when there is none for this biome or nowhere to stand.
     */
    private findLevelStart(): { x: number; y: number } | null {
        const goTo = store.getState().runtime?.goTo;
        if (!goTo) return null;
        store.dispatch(setGoTo(null));
        if (goTo.biome !== this.biome.id) return null;
        const distance = fractionForLevel(this.biome.id, goTo.areaLevel) * this.max_spawn_distance;
        if (distance <= 0) return null;
        return nearestAtDistance(this.spawn_grid, this.player_start, distance);
    }

    /**
     * God-mode start beside a POI: the centre of the named zone on the map's
     * `POI` layer, one tile below it so the player faces it. Null when there is
     * no such zone or that spot is solid.
     */
    private findPoiStart(name: string | undefined): { x: number; y: number } | null {
        if (!name) return null;
        const zone = this.map.findObject("POI", (object) => object.name === name);
        if (!zone || zone.x === undefined || zone.y === undefined) return null;

        const scale = this.biome.map.scale;
        const start = {
            x: (zone.x + (zone.width ?? 0) / 2) * scale,
            y: (zone.y + (zone.height ?? 0) + this.map.tileHeight / 2) * scale,
        };
        return this.isOpenAt(start.x, start.y) ? start : null;
    }

    /**
     * Fallback for a map with no usable start marker. Walks outward in a spiral from the middle of the
     * map, which the generator keeps clear of the water margin, so in practice
     * this lands on the first tile it tries.
     */
    private findOpenSpawn(): { x: number; y: number } {
        const scale = this.biome.map.scale;
        const step = this.map.tileWidth * scale;
        const centre = {
            x: (this.map.widthInPixels * scale) / 2,
            y: (this.map.heightInPixels * scale) / 2,
        };
        const spawn = this.nearestOpen(centre, step, 40);
        if (spawn) return spawn;

        // Every biome has a clear centre, so this is unreachable in practice —
        // but a spawn has to resolve to something rather than throw.
        console.warn(`${this.biome.id}: no open spawn found, falling back to map centre`);
        return centre;
    }

    /** The first open point in square rings `step` px apart around `from`, or null. */
    private nearestOpen(
        from: { x: number; y: number },
        step: number,
        rings: number
    ): { x: number; y: number } | null {
        for (let ring = 0; ring < rings; ring++) {
            for (let dy = -ring; dy <= ring; dy++) {
                for (let dx = -ring; dx <= ring; dx++) {
                    // Only the outer edge of each ring is new.
                    if (ring > 0 && Math.abs(dx) !== ring && Math.abs(dy) !== ring) continue;
                    const x = from.x + dx * step;
                    const y = from.y + dy * step;
                    if (this.isOpenAt(x, y)) return { x, y };
                }
            }
        }
        return null;
    }

    update(time: number, delta: number): void {
        let mouse = this.input.activePointer;

        if (this.player.alive) this.player.update(mouse, this.cursors, time, delta);
        this.boss_arena?.update(delta);
        // Despawn clocks advance on the scene's own delta, so they stop with it.
        if (!this.game_over) {
            this.director.update(delta);
            this.anchor_packs?.update();
        }
        this.minimap?.update({
            x: this.player.x,
            y: this.player.y,
            velocity: this.player.body?.velocity ?? { x: 0, y: 0 },
            view: this.cameras.main.worldView,
        });
        this.satchel?.update(this.player, this.player.alive && !this.game_over);
        this.spawn_overlay?.draw(this.player);
        this.miniboss_readout?.draw();

        // After the characters have moved and re-set their own depths.
        this.sortCharactersByFeet();
        this.updatePropOverlays();
        this.updateExitZone();
        this.updateLandmarks();

        if (this.cursors.esc?.isDown) {
            this.returnToTown();
        }
    }

    /**
     * The biome boss's arena (#1156) at the far edge, with its boss. The God
     * "Go to boss" start (`poi: BOSS_ARENA_POI`) arrives inside it.
     */
    private createBossArena(): void {
        this.boss_arena?.cleanup();
        this.boss_arena = undefined;
        const centre = this.findAuthoredArena() ?? findArena(this.spawn_grid, this.player_start);
        if (!centre) return;
        const tile = this.map.tileWidth * this.biome.map.scale;
        this.boss_arena = new BossArena({
            scene: this,
            biome: this.biome.id,
            centre,
            radius: ARENA_RADIUS_TILES * tile,
            entry: this.player_start,
            player: () => this.player,
            spawnBoss: (at) => this.spawnBoss(at),
            onMarked: (point) => this.minimap?.addBossArena(point.x, point.y),
            minimapShows: () => this.minimap?.showsBossArena() ?? false,
            depth: this.depth_group.UI - 1,
            bannerAt: () => ({
                x: this.zone ? this.zone.x + this.zone.width / 2 : this.scale.width / 2,
                y: this.zone ? this.zone.y + this.zone.height / 3 : this.scale.height / 3,
            }),
        });
        if (this.config.poi === BOSS_ARENA_POI) {
            const at = this.boss_arena.arrivalPoint();
            this.player.setPosition(at.x, at.y);
        }
        const arena = this.boss_arena;
        setBossHost({
            arena,
            arenaDepth: () =>
                this.max_spawn_distance > 0
                    ? Math.hypot(
                          arena.centre.x - this.player_start.x,
                          arena.centre.y - this.player_start.y
                      ) / this.max_spawn_distance
                    : 0,
            arenaTile: () => ({
                x: Math.floor(arena.centre.x / this.spawn_grid.tileWidth),
                y: Math.floor(arena.centre.y / this.spawn_grid.tileHeight),
            }),
            arenaOpenGround: () => openGroundShare(this.spawn_grid, arena.centre, arena.radius),
            returnToTown: () => this.returnToTown(),
        });
    }

    // A `boss-arena` zone on the map's POI layer, when a boss's arena POI
    // (#1157–#1159) authors one: its centre, in world px.
    private findAuthoredArena(): Point | null {
        const zone = this.map.findObject("POI", (object) => object.name === BOSS_ARENA_POI);
        if (!zone || zone.x === undefined || zone.y === undefined) return null;
        const scale = this.biome.map.scale;
        return {
            x: (zone.x + (zone.width ?? 0) / 2) * scale,
            y: (zone.y + (zone.height ?? 0) / 2) * scale,
        };
    }

    /** The biome's boss, at its band's level wherever it stands (#1156). */
    spawnBoss({ x, y }: Point): BiomeBoss {
        const id = this.biome.boss;
        const config = enemyTypes[id] as EnemyConfig;
        const { damage, speed, range, attack_speed, health_max, health_regen_rate } = config;
        const attributes = {
            damage,
            speed,
            range,
            attack_speed,
            health_max,
            health_regen_rate,
            health_regen_value: config.health_regen_value ?? 0,
        };
        const boss = new BiomeBoss({
            scene: this,
            key: id,
            attributes,
            type: config.type,
            x,
            y,
            target: null,
            loot_table: [],
            active_group: this.active_enemies,
            coin_multiplier: config.coin_multiplier,
            tier: config.tier,
            // Wakes only once the player steps into the arena (BossArena.seal).
            aggro_radius: 1,
            difficulty: bossDifficulty(BOSS_LEVEL[this.biome.id]),
            abilities: config.abilities,
            sprite_scale: spriteScale(id),
        });
        this.enemies.add(boss);
        return boss;
    }

    /** Progression tool "Go to <biome> boss": straight into that arena. */
    private onBossTripRequest(biome: BiomeId | null): void {
        if (!biome) return;
        store.dispatch(clearBossTripRequest());
        store.dispatch(setCurrentArea(biome));
        this.scene.start("BiomeScene", { ...this.config, biome, poi: BOSS_ARENA_POI });
    }

    private returnToTown(): void {
        console.log("Returning to town...");
        store.dispatch(setCurrentArea("town"));
        // Arrive back at the gate the player left through.
        // A God-mode POI start (e.g. "Go to boss") is for that one trip only.
        this.scene.start("TownScene", { ...this.config, poi: undefined, arrival: "gate" });
    }

    // Seeds the area: subscribe to enemy deaths, then start the spawn director
    // ticking. Enemies trickle in from the first tick; none are placed up front.
    startArea(): void {
        // Scene instances are reused, so drop any listener left by a previous
        // run before re-registering (same handler + context, so `off` matches).
        this.events.off("enemy:dead", this.onEnemyDead, this);
        this.events.on("enemy:dead", this.onEnemyDead, this);
        this.events.off("miniboss:spawned", this.announceMiniboss, this);
        this.events.on("miniboss:spawned", this.announceMiniboss, this);

        // Read once per area entry, so a Debug settings change applies the next
        // time an area is entered rather than mid-run.
        const settings = readSettings();
        const tuning = resolveAreaTuning(settings);
        this.director = new SpawnDirector(tuning, this.spawnHost());
        this.anchor_packs = new AnchorPacks(this.readAnchorPacks(), {
            playerPosition: () => ({ x: this.player.x, y: this.player.y }),
            sightRadius: () => this.director.radius(),
            spawnPack: (anchor, members, onDespawn) =>
                this.spawnAnchorPack(anchor, members, onDespawn),
            onCleared: (anchor) => this.events.emit("anchor:cleared", anchor),
            random: Math.random,
        });

        this.spawn_overlay?.cleanup();
        this.spawn_overlay =
            settings.debug && settings.spawnDebugOverlay
                ? new SpawnDebugOverlay(this, this.director)
                : undefined;
        this.miniboss_readout?.cleanup();
        this.miniboss_readout =
            settings.debug && settings.minibossDebugReadout
                ? new MinibossChanceReadout(this, this.director)
                : undefined;
        this.miniboss_readout?.layout(this.zone);
        this.removeSpawnTimer();
        this.spawn_timer = this.time.addEvent({
            delay: tuning.spawnIntervalMs,
            loop: true,
            callback: () => this.director.tick(),
        });
    }

    onEnemyDead(enemy: Enemy): void {
        if (this.game_over) return;
        this.director.onEnemyDead(enemy);
        this.anchor_packs?.onEnemyDead(enemy);
    }

    /**
     * "ROAR!" at the screen edge in the miniboss's direction, on every miniboss spawn
     * (its first, and each respawn after a despawn). Positions are converted to
     * screen px, since the word is pinned to the camera.
     */
    announceMiniboss(miniboss: { x: number; y: number }): void {
        const camera = this.cameras.main;
        const toScreen = (p: { x: number; y: number }) => ({
            x: (p.x - camera.worldView.x) * camera.zoom,
            y: (p.y - camera.worldView.y) * camera.zoom,
        });
        new MinibossRoar(
            this,
            { width: this.scale.width, height: this.scale.height },
            toScreen(this.player),
            toScreen(miniboss)
        );
    }

    /** The scene side of the spawn director: everything it reads or creates. */
    private spawnHost(): SpawnHost<Enemy, EnemyType> {
        return {
            playerPosition: () => ({ x: this.player.x, y: this.player.y }),
            playerStart: () => this.player_start,
            playerVelocity: () => this.player.body?.velocity ?? { x: 0, y: 0 },
            view: () => ({
                width: this.scale.width,
                height: this.scale.height,
                zoom: this.cameras.main.zoom,
            }),
            isSpawnable: (rect) => isFootprintSpawnable(this.spawn_grid, rect),
            footprint: (id, miniboss) => this.enemyFootprint(id, miniboss),
            pickRegular: () => this.pickFromPool(),
            pickMiniboss: () => this.pickFromPool(),
            difficultyAt: (point) => this.difficultyAt(point),
            distanceFromStart: (point) => ({
                distance: Math.hypot(point.x - this.player_start.x, point.y - this.player_start.y),
                fraction: this.difficultyContextAt(point).fraction,
            }),
            spawnRegular: (id, at, difficulty, pack) => {
                const enemy = this.spawnEnemy(id, at, difficulty);
                enemy.pack = pack;
                return enemy;
            },
            spawnMiniboss: (id, at, difficulty) => this.spawnMiniboss(id, at, difficulty),
            onAreaCleared: () => this.areaCleared(),
            onMinibossSpawned: (miniboss) => this.events.emit("miniboss:spawned", miniboss),
            random: Math.random,
        };
    }

    // Every biome has a non-empty pool; the fallback only keeps the type total.
    /**
     * A creature from the biome's pool, weighted by species tier for how far
     * out the player is (#598): the weakest likelier near the start, the
     * strongest out at the far edge. Measured at the player rather than each
     * spawn point: a configuration lands just off screen, so the two differ by
     * a few percent of the map at most.
     */
    /** This biome's species (Combat lab mixed packs, #1175). */
    speciesPool(): EnemyType[] {
        return [...this.enemy_pool];
    }

    private pickFromPool(): EnemyType {
        const pool = this.enemy_pool;
        if (pool.length === 0) return "baby-ghoul";
        const { fraction } = this.difficultyContextAt(this.player);
        const tiers = pool.map((id) => (enemyTypes[id] as EnemyConfig).tier);
        return weightedPick(pool, speciesWeights(tiers, fraction), Math.random);
    }

    /**
     * The world-px body a creature will have. An enemy sizes itself to its
     * monster sprite's default frame, so this reads the same frame rather than
     * building the enemy to measure it, at the creature's own scale. A miniboss is
     * drawn `MINIBOSS_SCALE` times over.
     */
    private enemyFootprint(id: EnemyType, miniboss: boolean): { width: number; height: number } {
        const frame = this.textures.getFrame(id);
        const scale = miniboss ? MINIBOSS_SCALE : speciesScale(id);
        return { width: frame.width * scale, height: frame.height * scale };
    }

    removeSpawnTimer(): void {
        this.spawn_timer?.remove(false);
        this.spawn_timer = undefined;
    }

    gameOver(): void {
        this.game_over = true;
        // The trip's gains drop where the player fell (#1164).
        const spot = satchelSpot(this.player, this.arrival_point ?? this.player, (x, y) =>
            this.isOpenAt(x, y)
        );
        store.dispatch(dropHaul(spot.x, spot.y));
        // Playtest pacing log (#1152): where this death happened.
        if (store.getState().runtime?.pacing) {
            const { level } = this.difficultyContextAt(this.player);
            store.dispatch(
                recordPlaytestDeath({
                    biome: this.biome.name,
                    areaLevel: Math.round(level),
                })
            );
        }
        // Dying inside the area-cleared window must cancel the pending banner
        // timer, or it would pop during the game-over transition.
        this.removeAreaClearedTimer();
        // Stop spawning, despawning and counting while the transition runs.
        this.events.off("enemy:dead", this.onEnemyDead, this);
        this.director.stop();
        this.anchor_packs?.stop();
        this.removeSpawnTimer();
        this.physics.pause();
        this.enemies.runChildUpdate = false;
        this.allies?.halt();
        if (this.constructs?.scene) {
            for (const construct of this.constructs.getChildren()) construct.destroy();
        }
        this.time.delayedCall(
            1500,
            () => {
                store.dispatch(toggleHUD(false));
                this.scene.start("GameOverScene");
            },
            [],
            this
        );
    }

    setAreaClearedUI(): void {
        this.area_cleared_ui = this.add
            .container(300, 300)
            .setDepth(this.depth_group.TOP)
            // Pinned to the viewport: the camera follows the player now, so a
            // world-space banner would scroll off with the terrain.
            .setScrollFactor(0)
            .setVisible(false);
        Display.Align.In.Center(this.area_cleared_ui, this.zone);

        this.area_cleared_ui.add(addBanner(this, 0, 0, "AREA CLEARED", pixelFontSize(5)));
    }

    // The area is cleared: show the banner. Nothing calls this since the
    // miniboss stopped clearing areas (#594); it is kept for the boss epic, whose
    // boss's death will. The player leaves (town button or ESC) and re-entry
    // rebuilds the area.
    areaCleared(): void {
        if (this.area_cleared) return;
        this.area_cleared = true;

        // Delayed 1.5s after the boss dies so its loot has time to drop.
        // Scene clock timer (not setTimeout): pause-aware, and cancelled on
        // game over / shutdown so it can't fire after leaving the scene.
        this.removeAreaClearedTimer();
        this.area_cleared_timer = this.time.delayedCall(
            1500,
            () => {
                this.area_cleared_ui.setVisible(true);
            },
            [],
            this
        );
    }

    // This biome as the retune test seam sees it (src/store/retuneLab.ts).
    private retuneScene(): RetuneScene {
        return {
            biomeId: this.biome.id,
            hasPlayer: () => this.player?.active === true,
            areaLevelHere: () => this.difficultyContextAt(this.player).level,
            spawnNearPlayer: (species, multiplier) =>
                this.spawnEnemy(species, { x: this.player.x + 48, y: this.player.y }, multiplier),
            // The real kill path: death() tells the player, who takes the XP.
            defeat: (enemy) => (enemy as Enemy).emit("enemy:dead", enemy),
        };
    }

    /**
     * The stat multiplier for a spawn at `point` (#596, #1153): the biome's
     * area level there (its level band, entrance to furthest spawnable tile),
     * as statMultiplierForLevel.
     */
    difficultyAt(point: { x: number; y: number }): number {
        return this.difficultyContextAt(point).multiplier;
    }

    // The multiplier, area level and distance fraction at `point` (#596, #1153).
    difficultyContextAt(point: { x: number; y: number }): {
        multiplier: number;
        level: number;
        fraction: number;
    } {
        const fraction = distanceFraction(point, this.player_start, this.max_spawn_distance);
        const level = areaLevel(this.biome.id, fraction);
        return { multiplier: statMultiplierForLevel(level), level, fraction };
    }

    // Creates a regular enemy at a point the spawn director has already vetted,
    // at the difficulty of its configuration's centre. With `minion` (#628) it
    // is a summoned minion or split child: no loot, no XP, none of its
    // species' abilities (so a splitter's children never split), its sprite
    // drawn `minion.scale` times its species' sprite scale when given — sprite
    // only, like every creature's size (#633).
    spawnEnemy(
        enemyId: EnemyType,
        { x, y }: { x: number; y: number },
        difficulty = 1,
        minion?: MinionSpawnOptions
    ): Enemy {
        const enemy = enemyTypes[enemyId] as EnemyConfig;
        const { damage, speed, range, attack_speed, health_max, health_regen_rate } = enemy;
        const health_regen_value = enemy.health_regen_value ?? 0;

        // AssignType's constructor returns the Melee/Ranged/Healer instance it
        // builds, so the value is an Enemy even though TypeScript types `new
        // AssignType` as AssignType.
        const spawned = new AssignType(enemy.type, {
            scene: this,
            key: enemyId,
            attributes: {
                damage,
                speed,
                range,
                attack_speed,
                health_max,
                health_regen_rate,
                health_regen_value,
            },
            type: enemy.type,
            role: enemy.role,
            x,
            y,
            target: null, //this.player,
            active_group: this.active_enemies,
            // Rarer loot drops more freely from tougher enemies (#597); a
            // POI guardian's treasure is guaranteed on top (#1148).
            loot_table: withTreasure(
                boostLootTable(enemy.loot_table, lootDifficulty(difficulty)),
                enemy.treasure
            ),
            // Behaviour-preserving: the scripted waves always resolved this
            // to 1 (`wave_multiplier || 1` with nothing passed), and
            // Enemy.setStats scales off it — ×1.2 damage, ×2 health. Kept
            // at 1 so removing the wave mechanic does not change enemy
            // stats; distance × biome difficulty (#596) multiplies on top.
            wave_multiplier: 1,
            difficulty,
            coin_multiplier: enemy.coin_multiplier,
            tier: enemy.tier,
            sprite_scale: spriteScale(enemyId) * (minion?.scale ?? 1),
            ...(minion
                ? { minion: { health_max: minion.health_max } }
                : { abilities: enemy.abilities }),
        }) as unknown as Enemy;
        const scale = speciesScale(enemyId);
        if (scale !== 1) spawned.setScale(scale);
        this.enemies.add(spawned);
        return spawned;
    }

    /**
     * MinionHost (#628): spawns a minion of `species` beside `parent`, through
     * spawnEnemy at the parent's difficulty, and hands it to the director so it
     * counts towards the live cap and despawns like any regular. Lands on open
     * ground near the parent, else where the parent stands. Null on game over.
     */
    spawnMinion(species: EnemyType, parent: Enemy, options: MinionSpawnOptions = {}): Enemy | null {
        if (this.game_over) return null;
        const frame = this.textures.getFrame(species);
        // The body, not the sprite: `options.scale` sizes the sprite alone.
        const scale = speciesScale(species);
        const size = { width: frame.width * scale, height: frame.height * scale };
        const at = this.minionPoint(parent, size);
        const spawned = this.spawnEnemy(species, at, parent.difficulty, options);
        this.director.adopt(spawned, size, parent.difficulty);
        return spawned;
    }

    // A point within MINION_SPAWN_RADIUS of `parent` whose footprint is open land.
    private minionPoint(
        parent: { x: number; y: number },
        size: { width: number; height: number }
    ): { x: number; y: number } {
        for (let i = 0; i < MINION_SPAWN_ATTEMPTS; i++) {
            const angle = Math.random() * Math.PI * 2;
            const distance = MINION_SPAWN_RADIUS * (0.5 + Math.random() * 0.5);
            const point = {
                x: parent.x + Math.cos(angle) * distance,
                y: parent.y + Math.sin(angle) * distance,
            };
            const rect = {
                x: point.x - size.width / 2,
                y: point.y - size.height / 2,
                ...size,
            };
            if (isFootprintSpawnable(this.spawn_grid, rect)) return point;
        }
        return { x: parent.x, y: parent.y };
    }

    // Promotes one of the area's own creatures into the area miniboss, at a point
    // the spawn director has already vetted. A respawn after a despawn comes
    // through here too, so it is a fresh promotion at full health, at the
    // difficulty of where it now stands.
    spawnMiniboss(
        minibossId: EnemyType,
        { x, y }: { x: number; y: number },
        difficulty = 1
    ): Enemy {
        const miniboss = promoteToMiniboss(minibossId);
        const { damage, speed, range, attack_speed, health_max, health_regen_rate } = miniboss;
        const health_regen_value = miniboss.health_regen_value ?? 0;

        const spawned = new Miniboss({
            scene: this,
            key: minibossId,
            attributes: {
                damage,
                speed,
                range,
                attack_speed,
                health_max,
                health_regen_rate,
                health_regen_value,
            },
            type: miniboss.type,
            role: minibossRole(roleOf(enemyTypes[minibossId] as EnemyConfig)),
            x,
            y,
            target: this.player,
            // Its one guaranteed special and scroll stay one (#597).
            loot_table: boostLootTable(
                miniboss.loot_table,
                lootDifficulty(difficulty),
                MINIBOSS_PINNED_LOOT
            ),
            active_group: this.active_enemies,
            coin_multiplier: miniboss.coin_multiplier,
            tier: miniboss.tier,
            aggro_radius: miniboss.aggro_radius,
            difficulty,
            abilities: miniboss.abilities,
        });
        this.enemies.add(spawned);
        return spawned;
    }

    /**
     * God-mode spawn picker (#623): clears the request, then spawns the chosen
     * species (as a regular or a miniboss) at the nearest open spot beside the
     * player, at that spot's difficulty. Bypasses the spawn director, so the
     * creature counts towards neither the live cap nor the miniboss roll and is
     * never despawned — normal spawning is untouched.
     */
    onDebugSpawnRequest(request: DebugSpawnRequest | null): Enemy | null {
        if (!request) return null;
        store.dispatch(clearDebugSpawnRequest());
        if (this.game_over || !(request.id in enemyTypes)) return null;

        const size = this.enemyFootprint(request.id, request.miniboss);
        const player = {
            x: this.player.x,
            y: this.player.y,
            width: this.player.width,
            height: this.player.height,
        };
        const point = findDebugSpawnPoint(player, size, (rect) =>
            isFootprintSpawnable(this.spawn_grid, rect)
        );
        if (!point) {
            console.warn(`Debug spawn: no open spot near the player for ${request.id}`);
            return null;
        }

        const difficulty = this.difficultyAt(point);
        return request.miniboss
            ? this.spawnMiniboss(request.id, point, difficulty)
            : this.spawnEnemy(request.id, point, difficulty);
    }

    removeAreaClearedTimer(): void {
        if (this.area_cleared_timer) {
            this.area_cleared_timer.remove(false);
            delete this.area_cleared_timer;
        }
    }

    shutdown(): void {
        registerRetuneScene(undefined);
        this.release_combat_lab?.();
        this.release_combat_lab = undefined;
        // The selected enemy is destroyed with this run. Left set, the next run's
        // Player.update would keep chasing its old position via goToRange() and
        // override every move tap (#768). First, so a later throw can't skip it.
        this.selected = null;
        this.release_drop_lab?.();
        this.release_drop_lab = undefined;
        this.release_safe_zone?.();
        this.minimap?.cleanup();
        this.minimap = undefined;
        this.satchel?.cleanup();
        this.satchel = undefined;
        if (this.haul_world) setHaulWorld(null, this.haul_world);
        this.haul_world = undefined;
        if (this.UI && this.UI.cleanup) {
            this.UI.cleanup();
        }

        if (this.player && this.player.cleanup) {
            this.player.cleanup();
        }

        this.input.off("pointerdown");
        this.input.off("pointermove");
        this.input.off("pointerup");

        this.events.off("player:dead");
        this.events.off("enemy:dead", this.onEnemyDead, this);
        this.events.off("miniboss:spawned", this.announceMiniboss, this);

        this.removeAreaClearedTimer();
        this.removeSpawnTimer();
        this.anchor_packs = undefined;
        this.spawn_overlay?.cleanup();
        this.spawn_overlay = undefined;
        this.miniboss_readout?.cleanup();
        this.miniboss_readout = undefined;

        // Colliders registered against the tilemap layers. The Arcade plugin
        // tears its world down before the scene's own SHUTDOWN handler runs, so
        // `physics.world` is often already null here — optional-chain rather
        // than assume, or the throw takes the rest of this method with it and
        // the travel subscription below never gets released.
        this.map_colliders.forEach((collider) => this.physics?.world?.removeCollider(collider));
        this.map_colliders = [];
        if (this.enemy_collider) this.physics?.world?.removeCollider(this.enemy_collider);
        this.enemy_collider = undefined;
        this.allies?.cleanup();
        this.allies = undefined;
        if (this.constructs?.scene) {
            for (const construct of this.constructs.getChildren()) construct.destroy();
        }
        this.constructs = undefined;
        this.collision_layers = [];
        this.shore = undefined;
        this.cliff_edges = undefined;
        this.chest_blocks = undefined;

        this.prop_depth?.cleanup();
        this.prop_depth = undefined;
        this.chests?.cleanup();
        this.chests = undefined;
        this.boss_arena?.cleanup();
        this.boss_arena = undefined;
        setBossHost(null);
        this.boss_trip_subscription?.();
        this.boss_trip_subscription = undefined;
        this.prop_layers = [];

        // Release the travel-request subscription.
        if (this.travel_subscription) {
            this.travel_subscription();
            this.travel_subscription = undefined;
        }
        this.debug_spawn_subscription?.();
        this.debug_spawn_subscription = undefined;
    }
}
