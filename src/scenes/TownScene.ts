import { DEPTH_GROUP, type DepthGroup } from "@config/depth";
import { setTownBridge, setTownReady } from "@/lib/townPresence";
import { isUnlocked } from "@/lib/biomeUnlocks";
import { Scene, GameObjects, Geom, Input, Tilemaps, Types, Scenes } from "phaser";
import AssignClass from "@entities/Player/AssignClass";
import NavigationMap from "@helpers/pathfinding";
import type { Rect } from "@helpers/walkability";
import store from "@store";
import {
    toggleHUD,
    setCurrentArea,
    setPlayerPosition,
    switchUi,
    toggleUi,
    clearTravelRequest,
    clearTrialRequest,
    clearBossTripRequest,
} from "@store/gameReducer";
import { BOSS_ARENA_POI } from "@/lib/biomeBoss";
import mapStateToData from "@helpers/mapStateToData";
import type { PlayerType } from "@entities/Player/AssignClass";
import type { GameSceneConfig } from "@/scenes/SelectScene";
import { BIOMES, type BiomeId } from "@/scenes/biomes/biomes";
import UI from "@entities/UI/HUD";
import { footprintDepth, foregroundDepth } from "@helpers/foregroundDepth";
import { sortAtFeet, sortCharacter } from "@helpers/worldDepth";
import WorldPropDepth, { type DepthLayer } from "@scenes/WorldPropDepth";
import { addSafeZone } from "@/scenes/safeZone";
import type { PlayerName } from "@entities/Player/AssignClass";
import { specialTextureKey } from "@entities/Loot/Special";
import { FONTS, pixelFontSize } from "@config/fonts";
import { altarHint, altarState, type AltarState } from "@/lib/ascensionAltar";
import { poiActionLabel } from "@/lib/poiAction";
import { clearPoiRequest, setPoiPrompt, type PoiPrompt } from "@store/runtimeReducer";

// World px north of the entrance POI where a returning player appears. Clears
// the 32px interaction zone plus the player's height, and stays south of the
// town wall the gate opens through.
const GATE_SPAWN_OFFSET = 70;
// Return below the altar: clear of its interaction zone and just above the
// southern town props. Offsets are world px, like the gate offset above.
const ALTAR_SPAWN_OFFSET = { x: 0, y: 76 } as const;

export default class TownScene extends Scene {
    public navigation?: NavigationMap;
    public player!: PlayerType;
    private config!: GameSceneConfig;
    private cursors!: Phaser.Types.Input.Keyboard.CursorKeys & { esc?: Input.Keyboard.Key };
    private global_game_width!: number;
    private global_game_height!: number;
    private townMap!: Tilemaps.Tilemap;
    private interactionZones!: GameObjects.Group;
    private zone!: GameObjects.Zone;
    // Detaches the safe zone's resize/inset listeners; called from shutdown().
    private release_safe_zone?: () => void;
    // POI zone the player is currently standing on, or null. Standing on a
    // usable POI shows its action button (#771); tapping it interacts.
    private activeZone: GameObjects.Zone | null = null;
    // The POI action button last published to the store, or null.
    private poiPrompt: PoiPrompt | null = null;
    // Store subscription for taps on the POI action button.
    private poiSubscription?: () => void;
    // Set when returning from a biome: create() moves the player to the gate.
    private arrivingAtGate = false;
    // Set when returning from the ascension trial: create() places the player
    // in front of the altar.
    private arrivingAtAltar = false;
    // The altar's floating label and Soul Prism bob, rebuilt per visit.
    private altarLabel?: GameObjects.BitmapText;
    private lastAltarState?: AltarState;
    private altarBob?: Phaser.Tweens.Tween;
    // Store subscription bridging the altar's path picker to this scene.
    private trialSubscription?: () => void;
    public depth_group: DepthGroup = { ...DEPTH_GROUP };
    private propDepth?: WorldPropDepth;
    private depthObjects: GameObjects.Sprite[] = [];

    private createAnimationForSprite(
        sprite: GameObjects.Sprite,
        animConfig: {
            key: string;
            frameStart: number;
            frameEnd: number;
            frameRate: number;
            repeat?: number;
        }
    ): void {
        if (!this.anims.exists(animConfig.key)) {
            this.anims.create({
                key: animConfig.key,
                frames: this.anims.generateFrameNumbers(sprite.texture.key, {
                    start: animConfig.frameStart,
                    end: animConfig.frameEnd,
                }),
                frameRate: animConfig.frameRate,
                repeat: animConfig.repeat ?? -1,
            });
        }

        sprite.play(animConfig.key);
    }
    private UI!: UI;
    private collisionIdleTimer?: Phaser.Time.TimerEvent;
    // Store subscription bridging the React biome picker to this scene; released
    // in shutdown() per the lifecycle convention.
    private travelSubscription?: () => void;
    // Progression tool "Go to <biome> boss" (#1156); released in cleanup.
    private bossTripSubscription?: () => void;

    constructor() {
        super({ key: "TownScene" });
    }

    init(config: GameSceneConfig): void {
        // Resolve the class once and keep it on the config, because the config
        // is forwarded to BiomeScene on travel and BiomeScene cannot start
        // without `type`. The town can be entered with no class in its data —
        // GameOverScene's restart passes none, and Phaser only replaces a
        // scene's data when new data is given, so if the town was never
        // started with a class (e.g. Start Location "combat") it has none.
        // `arrival` is consumed here and not kept on the config, so it is not
        // forwarded to BiomeScene on the next travel.
        const { arrival, ...rest } = config ?? {};
        this.arrivingAtGate = arrival === "gate";
        this.arrivingAtAltar = arrival === "altar";
        this.config = {
            ...rest,
            type: rest.type || store.getState().game.character || undefined,
        };
    }

    create(): void {
        store.dispatch(setCurrentArea("town"));

        const scene_padding = 40;
        this.global_game_width = this.scale.width;
        this.global_game_height = this.scale.height;
        // Layout zone for the HUD: kept clear of the notch/home indicator and
        // re-fitted (with the HUD re-aligned) on resize or inset changes.
        const safe_zone = addSafeZone(this, scene_padding, () => this.UI.layout());
        this.zone = safe_zone.zone;
        this.release_safe_zone = safe_zone.release;

        // Town is a non-combat hub, so hide the spell slots and the coin purse.
        this.UI = new UI(this, {
            showSpellFrames: false,
            showCoinCount: false,
        });

        this.input.on(
            "pointerdown",
            (pointer: Input.Pointer, gameObject: GameObjects.GameObject[]) => {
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

        const character = this.config.type;
        if (!character) throw new Error("No character selected for town scene");
        this.player = new AssignClass(character, {
            scene: this,
            x: 90,
            y: 220,
            immovable: false,
            // The town is a non-combat hub: spawn with no abilities so no spells
            // or ability buttons are created here.
            abilities: [],
        }) as PlayerType;

        // Create town map first to set up world bounds
        this.createTownEnvironment();

        if (this.arrivingAtGate) {
            const gate = this.getGateSpawn();
            if (gate) this.player.setPosition(gate.x, gate.y);
        } else if (this.arrivingAtAltar) {
            const altar = this.getPoiPosition("altar");
            if (altar) {
                this.player.setPosition(
                    altar.x + ALTAR_SPAWN_OFFSET.x,
                    altar.y + ALTAR_SPAWN_OFFSET.y
                );
            }
        }

        if (this.input.mouse) {
            (this.input.mouse as Input.Mouse.MouseManager & { capture: boolean }).capture = true;
        }
        if (this.input.keyboard) {
            this.cursors = this.input.keyboard.createCursorKeys();
            this.cursors.esc = this.input.keyboard.addKey(Input.Keyboard.KeyCodes.ESC);
        }

        this.setupCollisions();
        this.setupPOIInteractions();
        this.createAltar();

        this.createTownUI();

        store.dispatch(toggleHUD(true));

        // The biome picker writes a travel request into the store; act on it once
        // and clear it, so a stale request cannot fire again on the next visit.
        this.travelSubscription = mapStateToData("travelRequest", (destination) =>
            this.onTravelRequest(destination as BiomeId | "town" | null)
        );
        // Progression's "Go to <biome> boss" (#1156): straight into that arena,
        // locked or not (a God-mode playtest tool).
        this.bossTripSubscription = mapStateToData("bossTripRequest", (biome) =>
            this.onBossTripRequest(biome as BiomeId | null)
        );
        // The altar's path picker writes the pick; start the trial with it.
        this.trialSubscription = mapStateToData("trialRequest", (second) =>
            this.onTrialRequest(second as PlayerName | null)
        );
        // The POI action button writes the tapped POI; interact with it.
        this.poiSubscription = mapStateToData(
            "poiRequest",
            (poi) => this.onPoiRequest(poi as string | null),
            { slice: "runtime" }
        );
        // RENDER fires after the camera has scrolled for this frame, so the
        // button's screen position matches what was just drawn.
        this.events.on(Scenes.Events.RENDER, this.publishPoiPrompt, this);

        // Phaser fires SHUTDOWN on every transition away from this scene and
        // does not call shutdown() for us. Wiring cleanup to the event — rather
        // than calling it by hand before scene.start() — is the documented
        // lifecycle hook, and it is what makes the teardown symmetric with
        // create() no matter how the scene is left (picker, ESC, game over).
        // BiomeScene already does this.
        this.events.once(Scenes.Events.SHUTDOWN, this.shutdown, this);

        this.cameras.main.startFollow(this.player);
        setTownReady(true);
        setTownBridge({
            poiPosition: (poi) => this.getPoiPosition(poi),
            placePlayer: ({ x, y }) => this.player.setPosition(x, y),
        });
    }

    private createTownEnvironment(): void {
        this.townMap = this.make.tilemap({ key: "town-map" });

        // The first parameter must match the tileset name in the .tmj file exactly
        // The second parameter must match the loaded image key from LoadScene
        const tilesets = {
            forestVillageObjects: this.townMap.addTilesetImage(
                "forestVillageObjects_",
                "forestVillageObjects"
            ),
            forestPath: this.townMap.addTilesetImage("forestPath_", "forestPath"),
            forestResources: this.townMap.addTilesetImage("forest_ [resources]", "forestResources"),
            forestTerrain: this.townMap.addTilesetImage("forest_", "forestTerrain"),
            forestStructures: this.townMap.addTilesetImage(
                "forestVillageStructures_ [stallsWatchtower]",
                "forestVillageStructures"
            ),
            forestBridgeHorizontal: this.townMap.addTilesetImage(
                "forest_ [bridgeHorizontal]",
                "forestBridgeHorizontal"
            ),
            forestBridgeVertical: this.townMap.addTilesetImage(
                "forest_ [bridgeVertical]",
                "forestBridgeVertical"
            ),
            forestFencesAndWalls: this.townMap.addTilesetImage(
                "forest_ [fencesAndWalls]",
                "forestFencesAndWalls"
            ),
            forestFountain: this.townMap.addTilesetImage("forest_ [fountain]", "forestFountain"),
            home: this.townMap.addTilesetImage("greenHouse_0_0", "home"),
            greathall: this.townMap.addTilesetImage("redHouse_3_0", "greathall"),
            armory: this.townMap.addTilesetImage(
                "forestVillage/stalls_/stall_blue_long.png",
                "armory"
            ),
            huntersLodge: this.townMap.addTilesetImage(
                "forestVillage/stalls_/tower_green.png",
                "huntersLodge"
            ),
            alchemist: this.townMap.addTilesetImage(
                "forestVillage/stalls_/stall_green_short.png",
                "alchemist"
            ),
            arcanum: this.townMap.addTilesetImage(
                "forestVillage/stalls_/stall_red_short.png",
                "arcanum"
            ),
            wells: this.townMap.addTilesetImage("wells", "wells"),
            furnace_lit: this.townMap.addTilesetImage("furnace_lit", "furnace_lit"),
            container_stacks: this.townMap.addTilesetImage(
                "forestVillageObjects_container_stacks",
                "container_stacks"
            ),
            stool: this.townMap.addTilesetImage(
                "forestVillage/props_/forestVillageObjects_stool.png",
                "stool"
            ),
            signs: this.townMap.addTilesetImage("forest_resources_signs", "signs"),
            containers: this.townMap.addTilesetImage(
                "forestVillageObjects_containers",
                "containers"
            ),
            tableObjects: this.townMap.addTilesetImage("tableObjects_", "tableObjects"),
            stallObjects: this.townMap.addTilesetImage("stallObjects_", "stallObjects"),
            fire: this.townMap.addTilesetImage("fire", "fire"),
            fountain_flowing: this.townMap.addTilesetImage("fountain_flowing", "fountain_flowing"),
            stalls: this.townMap.addTilesetImage("stalls", "stalls"),
            outdoor_tables: this.townMap.addTilesetImage(
                "forestVillageObjects_outdoor_tables",
                "outdoor_tables"
            ),
            forest_trees: this.townMap.addTilesetImage("forest_resources_trees", "forest_trees"),
            forest_bushes_rocks: this.townMap.addTilesetImage(
                "forest_resources_bushes_rocks_ores",
                "forest_bushes_rocks"
            ),
            stash: this.townMap.addTilesetImage("stash", "stash"),
            sign_post: this.townMap.addTilesetImage("fantasy/forest_/sign_post.png", "sign_post"),
            bench: this.townMap.addTilesetImage(
                "forestVillage/props_/forestVillageObjects_bench.png",
                "bench"
            ),
            table: this.townMap.addTilesetImage(
                "forestVillage/props_/forestVillageObjects_table.png",
                "table"
            ),
            bench_long: this.townMap.addTilesetImage(
                "forestVillage/props_/forestVillageObjects_bench_long.png",
                "bench_long"
            ),
            quest_board: this.townMap.addTilesetImage(
                "fantasy/forest_/quest_board.png",
                "quest_board"
            ),
            sign_post_flipped: this.townMap.addTilesetImage(
                "fantasy/forest_/sign_post_flipped.png",
                "sign_post_flipped"
            ),
            boulder: this.townMap.addTilesetImage(
                "fantasy/forest_/forest_resources_boulder.png",
                "boulder"
            ),
            arch: this.townMap.addTilesetImage(
                "fantasy/forest_/forest_fencesAndWalls_arch.png",
                "arch"
            ),
            cloth_red: this.townMap.addTilesetImage(
                "forestVillage/stalls_/cloth_red.png",
                "cloth_red"
            ),
        };

        // The stallObjects sheet is authored in Tiled with a 16px single-edge
        // margin (7×5 = 35 tiles). Phaser's Tileset.updateTileData subtracts the
        // margin from *both* edges when recomputing `total`, which truncates this
        // sheet to 20 tiles — so decorations with higher ids (the awnings at tile
        // ids 23 and 25) fall outside the tileset's gid range and render as the
        // magenta "missing texture" box. Resetting the margin to 0 widens the gid
        // range to span the whole sheet; the sprites still draw the correct frame
        // from the separately-loaded 35-frame `stallObjects` texture, and this
        // tileset is only used by the flairs object layer (never a tile layer),
        // so the recomputed tile coordinates are irrelevant.
        tilesets.stallObjects?.setSpacing(0, 0);

        const allTilesets = Object.values(tilesets).filter((tileset) => tileset !== null);

        const footprints =
            this.townMap.getObjectLayer("collision map")?.objects.map((object) => ({
                left: object.x ?? 0,
                top: object.y ?? 0,
                right: (object.x ?? 0) + (object.width ?? 0),
                bottom: (object.y ?? 0) + (object.height ?? 0),
            })) ?? [];
        const depthLayers: DepthLayer[] = [];
        // The map author already split ground, structure faces and foreground
        // caps. Preserve that split and the exact Tiled layer order.
        this.townMap.layers.forEach((data, index) => {
            const layer = this.townMap.createLayer(data.name, allTilesets);
            if (!layer) return;
            layer.setScale(2);
            layer.setDepth(index - this.townMap.layers.length);
            if (layer instanceof Tilemaps.TilemapLayer && data.name.endsWith("foreground")) {
                depthLayers.push({
                    layer,
                    depthAt: (tile) => {
                        const depth = foregroundDepth(
                            {
                                left: tile.pixelX,
                                top: tile.pixelY,
                                right: tile.pixelX + tile.width,
                                bottom: tile.pixelY + tile.height,
                            },
                            footprints
                        );
                        return depth === undefined ? undefined : layer.y + depth * layer.scaleY;
                    },
                });
            }
        });

        this.propDepth = new WorldPropDepth(this, depthLayers);
        this.createObjectLayers(footprints);

        const originalMapWidth = this.townMap.widthInPixels;
        const originalMapHeight = this.townMap.heightInPixels;
        const mapWidth = originalMapWidth * 2;
        const mapHeight = originalMapHeight * 2;

        this.physics.world.setBounds(0, 0, mapWidth, mapHeight);

        this.cameras.main.setBounds(0, 0, mapWidth, mapHeight);
    }

    private createObjectLayers(footprints: Parameters<typeof foregroundDepth>[1]): void {
        // A stall is assembled across buildings, props and flairs. Resolve
        // its ground anchor once, then share it with every object authored on
        // the same baseline inside its width (cloth, signs and merchandise).
        const shopAnchors = (this.townMap.getObjectLayer("buildings")?.objects ?? [])
            .filter((object) => ["armory", "alchemist", "arcanum"].includes(object.name))
            .map((object) => {
                const left = object.x ?? 0;
                const right = left + (object.width ?? 0);
                const bottom = object.y ?? 0;
                const centre = (left + right) / 2;
                return {
                    left,
                    right,
                    bottom,
                    depth: foregroundDepth(
                        { left: centre, right: centre, top: bottom - 16, bottom },
                        footprints
                    ),
                };
            });
        const layerNames = [
            "buildings",
            "props",
            "trees",
            "flairs",
            "stash",
            "fire",
            "fountain",
            "furnace",
        ];

        layerNames.forEach((layerName) => {
            const sprites = this.townMap.createFromObjects(layerName, {});

            sprites.forEach((gameObject) => {
                if (gameObject instanceof GameObjects.Sprite) {
                    const sprite = gameObject as GameObjects.Sprite;
                    sprite.setScale(2);
                    sprite.setX(sprite.x * 2);
                    sprite.setY(sprite.y * 2);
                    sortAtFeet(sprite, sprite);
                    const bottom = sprite.depth / 2;
                    const left = (sprite.x - sprite.displayWidth / 2) / 2;
                    const right = left + sprite.displayWidth / 2;
                    const top = bottom - sprite.displayHeight / 2;
                    // Sort at the collision shape, not the padded artwork.
                    const ground = footprintDepth({ left, top, right, bottom }, footprints);
                    if (ground !== undefined) sprite.setDepth(ground * 2);
                    const shop = shopAnchors.find(
                        (anchor) =>
                            bottom === anchor.bottom && left >= anchor.left && right <= anchor.right
                    );
                    // Equal depths preserve the authored object/layer order.
                    if (shop?.depth !== undefined) sprite.setDepth(shop.depth * 2);
                    this.depthObjects.push(sprite);
                    this.addAnimationsToSprite(sprite);
                }
            });
        });
    }

    private addAnimationsToSprite(sprite: GameObjects.Sprite): void {
        const textureKey = sprite.texture.key;

        switch (textureKey) {
            case "furnace_lit":
                this.createAnimationForSprite(sprite, {
                    key: "furnace-anim",
                    frameStart: 0,
                    frameEnd: 7,
                    frameRate: 8,
                });
                break;

            case "fire":
                this.createAnimationForSprite(sprite, {
                    key: "fire-anim",
                    frameStart: 0,
                    frameEnd: 3,
                    frameRate: 10,
                });
                break;

            case "fountain_flowing":
                this.createAnimationForSprite(sprite, {
                    key: "fountain-anim",
                    frameStart: 0,
                    frameEnd: 3,
                    frameRate: 6,
                });
                break;
        }
    }

    // Just inside the town gate (the "entrance" POI), far enough north of its
    // interaction zone that arriving does not immediately reopen the picker.
    private getGateSpawn(): { x: number; y: number } | null {
        const entrance = this.townMap
            .getObjectLayer("POI")
            ?.objects.find((poi) => poi.name === "entrance");
        if (!entrance) return null;
        return { x: entrance.x! * 2, y: entrance.y! * 2 - GATE_SPAWN_OFFSET };
    }

    // A POI's position in world px (the map is drawn at 2×), or null.
    private getPoiPosition(name: string): { x: number; y: number } | null {
        const poi = this.townMap?.getObjectLayer("POI")?.objects.find((p) => p.name === name);
        if (!poi) return null;
        return { x: poi.x! * 2, y: poi.y! * 2 };
    }

    // The existing town boulder is the altar's base. Anchor the Soul Prism to
    // its top so moving the map object also moves the bobbing orb and label.
    private createAltar(): void {
        const base = this.children.getByName("altar-base");
        if (!(base instanceof GameObjects.Sprite)) return;
        const bounds = base.getBounds();
        let labelY = bounds.top;
        const prismKey = specialTextureKey("soul-prism");
        if (this.textures.exists(prismKey)) {
            // The boulder art has 4 world px of transparent padding above its
            // cap. Ending the orb at the frame top leaves that small gap.
            const prism = this.add
                .image(bounds.centerX, bounds.top, prismKey)
                .setOrigin(0.5, 1)
                .setDepth(base.depth + 1);
            labelY -= prism.displayHeight;
            this.altarBob = this.tweens.add({
                targets: prism,
                y: prism.y - 4,
                duration: 900,
                ease: "Sine.easeInOut",
                yoyo: true,
                repeat: -1,
            });
        }
        this.altarLabel = this.add
            .bitmapText(bounds.centerX, labelY, FONTS.outline, "", pixelFontSize(1))
            .setOrigin(0.5, 1)
            .setDepth(this.depth_group.UI - 1);
        this.refreshAltar();
    }

    // The altar's state from the store: level and ascension.
    private currentAltarState(): AltarState {
        const { level, ascension } = store.getState().game;
        return altarState(level.currentLevel, ascension);
    }

    private refreshAltar(): AltarState {
        const state = this.currentAltarState();
        this.lastAltarState = state;
        this.altarLabel?.setText(altarHint(state));
        return state;
    }

    // Tapping the altar's action button. `open` opens the path picker and `ascended` opens
    // it in respec mode (docs/specs/ascension.md, step 7b: coins + a Soul Prism,
    // applied instantly, no trial); below the level gate the label already says
    // what is needed.
    private onAltar(): void {
        switch (this.refreshAltar()) {
            case "open":
            case "ascended":
                store.dispatch(switchUi("altar"));
                store.dispatch(toggleUi("altar"));
                break;
            case "locked":
                break;
        }
    }

    // The picker chose a second class: start the trial. Re-checks the gate, so
    // a stale request cannot start a trial the altar would not offer.
    private onTrialRequest(second: PlayerName | null): void {
        if (!second) return;
        store.dispatch(clearTrialRequest());
        if (this.currentAltarState() !== "open") return;
        store.dispatch(setPlayerPosition({ x: this.player.x, y: this.player.y }));
        store.dispatch(setCurrentArea("trial"));
        // scene.start() fires SHUTDOWN, which runs cleanup.
        this.scene.start("TrialScene", { ...this.config, second });
    }

    private setupCollisions(): void {
        const collisionLayer = this.townMap.getObjectLayer("collision map");
        if (!collisionLayer) throw Error("Collision layer failed to load!");

        if (!this.player.body) {
            console.warn("Player physics body not ready, cannot set up collisions");
            return;
        }

        const obstacles: Rect[] = [];
        collisionLayer.objects.forEach((obj: Types.Tilemaps.TiledObject, index: number) => {
            // Tiled rect/ellipse objects always carry x/y/width/height; the
            // non-null assertions preserve the original arithmetic exactly.
            const scaledX = obj.x! * 2;
            const scaledY = obj.y! * 2;
            const scaledWidth = obj.width! * 2;
            const scaledHeight = obj.height! * 2;
            obstacles.push({ x: scaledX, y: scaledY, width: scaledWidth, height: scaledHeight });

            let collisionBody: GameObjects.GameObject;

            if (obj.ellipse) {
                const ellipse = this.add.ellipse(
                    scaledX + scaledWidth / 2,
                    scaledY + scaledHeight / 2,
                    scaledWidth,
                    scaledHeight
                );
                collisionBody = ellipse;
            } else {
                const rectangle = this.add.rectangle(
                    scaledX + scaledWidth / 2,
                    scaledY + scaledHeight / 2,
                    scaledWidth,
                    scaledHeight
                );
                collisionBody = rectangle;
            }

            // Enable physics and set as static body
            this.physics.add.existing(collisionBody, true);

            this.physics.add.collider(this.player, collisionBody, () => {
                // Debounced idle: only set to idle after 500ms of continuous collision
                this.handleCollisionIdle();
            });
        });
        this.navigation = new NavigationMap(this.physics.world.bounds, obstacles);
    }

    private handleCollisionIdle(): void {
        if (this.collisionIdleTimer) {
            this.collisionIdleTimer.destroy();
        }

        this.collisionIdleTimer = this.time.delayedCall(500, () => {
            if (this.player && this.player.body && this.player.body.speed < 20) {
                this.player.idle();
            }
            this.collisionIdleTimer = undefined;
        });
    }

    private setupPOIInteractions(): void {
        const poiLayer = this.townMap.getObjectLayer("POI");
        if (!poiLayer) {
            console.warn("No POI layer found in town map");
            return;
        }

        this.interactionZones = this.add.group();

        poiLayer.objects.forEach((poi: Types.Tilemaps.TiledObject) => {
            const scaledX = poi.x! * 2;
            const scaledY = poi.y! * 2;
            const zone = this.add.zone(scaledX, scaledY, 32, 32); // 64x64 pixel interaction area (2x scaled)

            const { interactionType, displayName } = this.mapPOIToInteraction(poi.name);

            zone.setData("type", interactionType);
            zone.setData("name", displayName);
            zone.setData("poi", poi.name);
            this.interactionZones.add(zone);
        });
    }

    private mapPOIToInteraction(poiName: string): { interactionType: string; displayName: string } {
        switch (poiName) {
            case "home":
                return { interactionType: "inn", displayName: "Home" };
            case "stash":
                return { interactionType: "storage", displayName: "Storage" };
            case "greathall":
                return { interactionType: "inn", displayName: "Great Hall" };
            case "armory":
                return { interactionType: "shop", displayName: "Armory" };
            case "alchemist":
                return { interactionType: "shop", displayName: "Alchemist" };
            case "arcanum":
                return { interactionType: "shop", displayName: "Arcanum" };
            case "merchant":
                return { interactionType: "shop", displayName: "Merchant" };
            case "blacksmith":
                return { interactionType: "shop", displayName: "Blacksmith" };
            case "entrance":
                return { interactionType: "dungeon", displayName: "Enter Dungeon" };
            case "altar":
                return { interactionType: "altar", displayName: "Altar of Ascension" };
            case "questboard":
                return { interactionType: "board", displayName: "Quest board" };
            default:
                return { interactionType: "unknown", displayName: poiName };
        }
    }

    private createTownUI(): void {
        // UI elements will be added later
    }

    // Enter/leave POI detection, run every frame: finds the zone the player is
    // standing on (if any). Standing on a POI no longer interacts by itself; it
    // shows the POI's action button (publishPoiPrompt) and a tap interacts
    // (onPoiRequest). Geometry is used rather than Arcade overlap callbacks so
    // it stays deterministic/testable.
    private updateInteractions(): void {
        if (!this.interactionZones) return;

        // God mode can change the level while the player is still on the POI.
        // The hint follows here; the altar's button follows in publishPoiPrompt.
        if (this.altarLabel && this.currentAltarState() !== this.lastAltarState) {
            this.refreshAltar();
        }

        const playerBounds = this.player.getBounds();
        this.activeZone = null;
        for (const child of this.interactionZones.getChildren()) {
            const zone = child as GameObjects.Zone;
            if (Geom.Rectangle.Overlaps(playerBounds, zone.getBounds())) {
                this.activeZone = zone;
                break;
            }
        }
    }

    // The action button for the POI the player stands on, or null when it has
    // none (log-only POIs, a locked altar). Centred just above the POI zone, in
    // screen px: under Scale.RESIZE canvas px are CSS px, and the canvas sits at
    // the overlay's top-left.
    private currentPoiPrompt(): PoiPrompt | null {
        const zone = this.activeZone;
        if (!zone) return null;
        const type = zone.getData("type") as string;
        const label = poiActionLabel(type, type === "altar" ? this.currentAltarState() : "locked");
        if (!label) return null;
        // Pinned to the POI, never to the player: half a player-height above
        // the zone top, enough to clear a player standing in the zone.
        const bounds = zone.getBounds();
        const top = bounds.top - this.player.getBounds().height / 2;
        const cam = this.cameras.main;
        return {
            poi: zone.getData("poi") as string,
            label,
            x: Math.round((bounds.centerX - cam.worldView.x) * cam.zoom + cam.x),
            y: Math.round((top - cam.worldView.y) * cam.zoom + cam.y),
        };
    }

    // Publishes the POI action button when it appears, moves, changes or goes.
    private publishPoiPrompt(): void {
        const next = this.currentPoiPrompt();
        const prev = this.poiPrompt;
        const same =
            (!prev && !next) ||
            (prev &&
                next &&
                prev.poi === next.poi &&
                prev.label === next.label &&
                prev.x === next.x &&
                prev.y === next.y);
        if (same) return;
        this.poiPrompt = next;
        store.dispatch(setPoiPrompt(next));
    }

    // The POI action button was tapped: interact with that POI, as walking onto
    // it used to. Drops a stale tap for a POI the player has left or that offers
    // no button.
    private onPoiRequest(poi: string | null): void {
        if (!poi) return;
        store.dispatch(clearPoiRequest());
        const zone = this.activeZone;
        if (!zone || this.currentPoiPrompt()?.poi !== poi) return;
        this.handleInteraction(zone.getData("type") as string, poi, zone.getData("name") as string);
    }

    private onBossTripRequest(biome: BiomeId | null): void {
        if (!biome || !(biome in BIOMES)) return;
        store.dispatch(clearBossTripRequest());
        store.dispatch(setPlayerPosition({ x: this.player.x, y: this.player.y }));
        store.dispatch(setCurrentArea(biome));
        this.scene.start("BiomeScene", { ...this.config, biome, poi: BOSS_ARENA_POI });
    }

    private onTravelRequest(destination: BiomeId | "town" | null): void {
        // "town" is for the biome scenes to consume — we are already here.
        if (!destination || destination === "town" || !(destination in BIOMES)) return;
        // Belt and braces: requestTravel already refuses a locked biome (#1155).
        if (!isUnlocked(store.getState().game.unlockedBiomes, destination)) {
            store.dispatch(clearTravelRequest());
            return;
        }

        store.dispatch(clearTravelRequest());
        store.dispatch(setPlayerPosition({ x: this.player.x, y: this.player.y }));
        store.dispatch(setCurrentArea(destination));
        // scene.start() stops this scene (firing SHUTDOWN, which runs cleanup)
        // and starts the target — the documented way to change scenes. Cleanup
        // is no longer invoked by hand here.
        this.scene.start("BiomeScene", { ...this.config, biome: destination });
    }

    // `poi` is the raw POI name (e.g. "armory"), which doubles as the UI menu key;
    // `displayName` is the human label (e.g. "Armory") used for logging.
    private handleInteraction(type: string, poi: string, displayName: string): void {
        store.dispatch(setPlayerPosition({ x: this.player.x, y: this.player.y }));

        // Eventually this should universal on scene change. But... see fig.1
        // this.shutdown();
        switch (type) {
            case "inn":
                console.log(`Entering ${displayName}...`);
                // Future: this.scene.start('InnScene', this.config);
                break;
            case "shop":
                // Shops open as a React overlay (Phase 13), mirroring the dungeon
                // entrance below: the POI name is the menu-registry key in UI.tsx.
                // Opening the overlay pauses this scene via the HUD's showUi
                // subscription; the X closes it and resumes the scene.
                store.dispatch(switchUi(poi));
                store.dispatch(toggleUi(poi));
                break;
            case "altar":
                this.onAltar();
                break;
            case "board":
                // Like a shop: the POI name is the menu key; opening it pays.
                store.dispatch(switchUi(poi));
                store.dispatch(toggleUi(poi));
                break;
            case "storage":
                console.log(`Accessing ${displayName}...`);
                // Future: Open storage interface
                break;
            case "dungeon":
                // The entrance opens the destination picker instead of starting a
                // scene. Opening the overlay pauses this scene (the HUD's showUi
                // subscription), and the actual transition happens in
                // onTravelRequest once the player picks a biome. Cancelling the
                // picker simply leaves them standing here.
                store.dispatch(switchUi("biomeSelect"));
                store.dispatch(toggleUi("biomeSelect"));
                break;
            default:
                console.log(`Interacting with ${displayName}...`);
                break;
        }
    }

    update(time: number, delta: number): void {
        if (!this.player) return;

        if (this.player.alive) {
            this.player.update(this.input.activePointer, this.cursors, time, delta);
        }
        // Track the POI the player stands on (its button is published on render).
        this.updateInteractions();
        sortCharacter(this.player);
        this.propDepth?.begin(this.player);
        this.propDepth?.add(this.player.hero);
        for (const sprite of this.depthObjects) this.propDepth?.add(sprite);
        this.propDepth?.end();
    }

    shutdown(): void {
        setTownReady(false);
        setTownBridge(null);
        this.propDepth?.cleanup();
        this.propDepth = undefined;
        this.depthObjects = [];
        // Runs from the SHUTDOWN event. Idempotent: every release below is a
        // no-op when it has already happened.
        this.release_safe_zone?.();
        if (this.UI && this.UI.cleanup) {
            this.UI.cleanup();
        }

        if (this.player && this.player.cleanup) {
            this.player.cleanup();
        }

        this.input.off("pointerdown");
        this.input.off("pointermove");
        this.input.off("pointerup");

        if (this.collisionIdleTimer) {
            this.collisionIdleTimer.destroy();
            this.collisionIdleTimer = undefined;
        }

        // Release the travel-request subscription (idempotent: shutdown() is
        // called directly from onTravelRequest as well as on scene shutdown).
        this.bossTripSubscription?.();
        this.bossTripSubscription = undefined;
        if (this.travelSubscription) {
            this.travelSubscription();
            this.travelSubscription = undefined;
        }
        this.trialSubscription?.();
        this.trialSubscription = undefined;
        this.poiSubscription?.();
        this.poiSubscription = undefined;
        this.events?.off(Scenes.Events.RENDER, this.publishPoiPrompt, this);
        this.activeZone = null;
        if (this.poiPrompt) {
            this.poiPrompt = null;
            store.dispatch(setPoiPrompt(null));
        }
        this.altarBob?.remove();
        this.altarBob = undefined;
        this.altarLabel = undefined;
    }
}
