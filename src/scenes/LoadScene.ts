import { GLASS_SPIRE_TEXTURE, GLASS_SPIRE_FRAME } from "@config/glassSpire";
import { STATUS_ATLAS } from "@entities/UI/StatusIcons";
import { Scene, GameObjects } from "phaser";
import createAnimations from "../config/animations";
import { BESTIARY_ATLAS } from "../config/bestiaryAnimations";
import store from "@store";
import { toggleUi } from "@store/gameReducer";
import createLogo from "./createLogo";
import { SFX } from "@services/sfx";
import { SPECIAL_ITEMS } from "@/types/game";
import { specialTextureKey } from "@entities/Loot/Special";
import { SCROLL_TEXTURE } from "@entities/Loot/Scroll";
import { schematicTextureKey } from "@entities/Loot/Schematic";
import { SCHEMATIC_QUALITIES, schematicImage } from "@helpers/schematicSprites";
import { MONSTER_PARTS_ATLAS } from "@entities/Loot/Crafting";
import { DROP_IMAGE } from "@helpers/scrollSprites";
import { CHARTER_TIERS, passiveDropImage } from "@helpers/passiveScrollSprites";
import { passiveDropTexture } from "@entities/Loot/PassiveScroll";
import { SEAL_SCHOOLS, sealedDropImage } from "@helpers/sealedScrollSprites";
import { DASH_LEAN_TEXTURE } from "@/config/dashLean";
import { STATUS_FX_CELL, STATUS_FX_TEXTURE } from "@/config/statusFx";
import { sealedDropTexture } from "@entities/Loot/SealedScroll";

/** Texture keys (= file basenames) baked by scripts/build-player-sheets.ts. */
const ASCENDED_SHEETS = [
    "knight",
    "paladin",
    "death-knight",
    "enchanter",
    "warden",
    "priest",
    "elementalist",
    "monk",
    "druid",
    "wizard",
    "warlock",
    "conjurer",
    "necromancer",
    "assassin",
    "hunter",
    "ascension-boss",
] as const;

export default class LoadScene extends Scene {
    private logo?: GameObjects.Container;
    private progressBar?: GameObjects.Graphics;

    constructor() {
        super({
            key: "LoadScene",
        });
    }
    preload() {
        const centerX = this.scale.width / 2;
        const centerY = this.scale.height / 2;

        // Intro splash: show the placeholder logo while the heavy asset load
        // below runs. The character sprite + font image were already loaded by
        // BootScene, so their textures are available synchronously here. Objects
        // added in preload() render while the loader works through its queue.
        this.logo = createLogo(this, { x: centerX, y: centerY - 60 });

        // Progress bar beneath the logo.
        const barWidth = Math.min(this.scale.width * 0.5, 400);
        const barX = centerX - barWidth / 2;
        const barY = centerY + 140;
        const progress = this.add.graphics();
        this.progressBar = progress;

        this.load.on("progress", (value: number) => {
            progress.clear();
            progress.fillStyle(0x000000, 0.4);
            progress.fillRect(barX - 2, barY - 2, barWidth + 4, 12);
            progress.fillStyle(0x00ff00, 1);
            progress.fillRect(barX, barY, barWidth * value, 8);
        });

        this.load.on("complete", () => {
            progress.destroy();
            this.progressBar = undefined;
        });

        this.load.setPath("graphics");
        this.load.image("resource-frame", "images/resource-frame.png");
        // The dash's lean frames (#1207), one per sheet: scripts/build-dash-leans.ts.
        this.load.spritesheet(DASH_LEAN_TEXTURE, "spritesheets/player/dash-lean.png", {
            frameWidth: 24,
            frameHeight: 32,
        });
        // Lingering status effects' overlays (#1226): scripts/build-status-fx.ts.
        this.load.spritesheet(STATUS_FX_TEXTURE, "spritesheets/effects/status-fx.png", {
            frameWidth: STATUS_FX_CELL,
            frameHeight: STATUS_FX_CELL,
        });
        this.load.spritesheet("player", "spritesheets/player/noob.gif", {
            frameWidth: 24,
            frameHeight: 32,
        });
        this.load.spritesheet("cleric", "spritesheets/player/cleric.gif", {
            frameWidth: 24,
            frameHeight: 32,
        });
        this.load.spritesheet("mage", "spritesheets/player/mage.gif", {
            frameWidth: 24,
            frameHeight: 32,
        });
        this.load.spritesheet("occultist", "spritesheets/player/occultist.gif", {
            frameWidth: 24,
            frameHeight: 32,
        });
        this.load.spritesheet("ranger", "spritesheets/player/ranger.gif", {
            frameWidth: 24,
            frameHeight: 32,
        });
        if (!this.textures.exists("warrior")) {
            this.load.spritesheet("warrior", "spritesheets/player/warrior.gif", {
                frameWidth: 24,
                frameHeight: 32,
            });
        }
        // Ascended classes + the ascension trial boss (docs/specs/ascension.md),
        // same 4×4 grid of 24×32 cells as the base class sheets.
        for (const key of ASCENDED_SHEETS) {
            this.load.spritesheet(key, `spritesheets/player/${key}.gif`, {
                frameWidth: 24,
                frameHeight: 32,
            });
        }
        this.load.image("blank-gif", "images/blank.gif");
        this.load.spritesheet("attack-swoosh", "spritesheets/swoosh.png", {
            frameWidth: 32,
            frameHeight: 32,
        });
        // The death haul's chest (#1164): one 32x32 frame per biome, in
        // HAUL_CHEST_FRAMES order (forest, desert, tundra).
        this.load.spritesheet("haul-chest", "spritesheets/haul-chest.png", {
            frameWidth: 32,
            frameHeight: 32,
        });
        this.load.spritesheet("coin-spin", "spritesheets/coin.png", {
            frameWidth: 16,
            frameHeight: 16,
        });
        this.load.spritesheet("gem-shine", "spritesheets/gem.png", {
            frameWidth: 32,
            frameHeight: 28,
        });
        this.load.atlas("dungeon", "atlas/atlas-dungeon.png", "atlas/atlas-dungeon.json");
        this.load.atlas("enemy", "atlas/atlas-enemy.png", "atlas/atlas-enemy.json");
        this.load.atlas(BESTIARY_ATLAS, "atlas/atlas-bestiary.png", "atlas/atlas-bestiary.json");
        this.load.atlas("icon", "atlas/atlas-icons.png", "atlas/atlas-icons.json");
        // 24px player bane and control-state icons for the HUD status rows (#639).
        this.load.atlas(STATUS_ATLAS, "atlas/atlas-status.png", "atlas/atlas-status.json");
        this.load.atlas("crafting", "atlas/crafting.png", "atlas/crafting.json");
        this.load.atlas(MONSTER_PARTS_ATLAS, "atlas/monster-parts.png", "atlas/monster-parts.json");
        // Every scroll world drop shares one generic sprite (#385).
        this.load.image(SCROLL_TEXTURE, `images/${DROP_IMAGE}`);
        // Passive scroll drops show their tier (#893).
        for (const tier of CHARTER_TIERS) {
            this.load.image(passiveDropTexture(tier), `images/${passiveDropImage(tier)}`);
        }
        // Sealed scroll drops show their school's wax seal (#1061).
        for (const school of SEAL_SCHOOLS) {
            this.load.image(sealedDropTexture(school), `images/${sealedDropImage(school)}`);
        }
        for (const quality of SCHEMATIC_QUALITIES) {
            this.load.image(schematicTextureKey(quality), `images/${schematicImage(quality)}`);
        }
        for (const layer of ["back", "front"]) {
            this.load.spritesheet(
                `second-dawn-${layer}`,
                `spritesheets/spells/second-dawn-${layer}.png`,
                {
                    frameWidth: 240,
                    frameHeight: 240,
                }
            );
        }
        this.load.spritesheet("heal-effect", "spritesheets/spells/heal.png", {
            frameWidth: 192,
            frameHeight: 192,
        });
        this.load.spritesheet("faith-effect", "spritesheets/spells/heal.png", {
            frameWidth: 192,
            frameHeight: 192,
        });
        this.load.spritesheet("siphonsoul-effect", "spritesheets/spells/heal.png", {
            frameWidth: 192,
            frameHeight: 192,
        });
        this.load.spritesheet("earthshield-effect", "spritesheets/spells/earthshield.png", {
            frameWidth: 150,
            frameHeight: 105,
        });
        this.load.spritesheet("manashield-effect", "spritesheets/spells/manashield.png", {
            frameWidth: 50,
            frameHeight: 50,
        });
        this.load.spritesheet("fireball-effect", "spritesheets/spells/fireball.png", {
            frameWidth: 87,
            frameHeight: 87,
        });
        this.load.spritesheet("enemy-bolt", "spritesheets/spells/enemy-bolt.png", {
            frameWidth: 24,
            frameHeight: 24,
        });
        this.load.spritesheet("frostbolt-effect", "spritesheets/spells/frostbolt.png", {
            frameWidth: 150,
            frameHeight: 67,
        });
        this.load.atlas(
            "siphon-soul",
            "atlas/spells/atlas-siphonsoul.png",
            "atlas/spells/atlas-siphonsoul.json"
        );
        this.load.spritesheet("smite-effect", "spritesheets/spells/smite.gif", {
            frameWidth: 100,
            frameHeight: 129,
        });
        this.load.spritesheet(GLASS_SPIRE_TEXTURE, "spritesheets/spells/glass-spire.png", {
            frameWidth: GLASS_SPIRE_FRAME.width,
            frameHeight: GLASS_SPIRE_FRAME.height,
        });
        this.load.image("snare-trap", "spritesheets/spells/snaretrap.gif");
        this.load.spritesheet("multishot-effect", "spritesheets/swoosh.png", {
            frameWidth: 32,
            frameHeight: 32,
        });
        this.load.spritesheet("whirlwind-effect", "spritesheets/spells/whirlwind.png", {
            frameWidth: 32,
            frameHeight: 32,
        });
        this.load.image("consecration", "spritesheets/spells/consecration.png");
        this.load.image("miasma", "spritesheets/spells/miasma.png");
        this.load.image("tiles", "tilesets/tileset_organic_extruded.png");
        this.load.tilemapTiledJSON("map", "tilesets/enchanted_forrest_map.json");

        this.load.tilemapTiledJSON("town-map", "tilesets/town-tiled-project.tmj");

        // Town tilesets (only the ones actually used in TMJ file)
        this.load.image(
            "forestVillageStructures",
            "tilesets/forestVillage/forestVillageStructures_ [stallsWatchtower].png"
        );
        this.load.image("forestVillageObjects", "tilesets/forestVillage/forestVillageObjects_.png");
        this.load.image("forestPath", "tilesets/fantasy/forest_/forestPath_.png");
        this.load.image(
            "forestBridgeHorizontal",
            "tilesets/fantasy/forest_/forest_ [bridgeHorizontal].png"
        );
        this.load.image(
            "forestBridgeVertical",
            "tilesets/fantasy/forest_/forest_ [bridgeVertical].png"
        );
        this.load.image(
            "forestFencesAndWalls",
            "tilesets/fantasy/forest_/forest_ [fencesAndWalls].png"
        );
        this.load.image("forestFountain", "tilesets/fantasy/forest_/forest_ [fountain].png");
        this.load.image("forestTerrain", "tilesets/fantasy/forest_/forest_.png");
        this.load.image("armory", "tilesets/forestVillage/stalls_/stall_blue_long.png");
        this.load.image("huntersLodge", "tilesets/forestVillage/stalls_/tower_green.png");
        this.load.image("alchemist", "tilesets/forestVillage/stalls_/stall_green_short.png");
        this.load.image("arcanum", "tilesets/forestVillage/stalls_/stall_red_short.png");
        this.load.image("tableObjects", "tilesets/forestVillage/interior_/tableObjects_.png");
        this.load.image("forestResources", "tilesets/fantasy/forest_/forest_ [resources].png");
        this.load.image("stool", "tilesets/forestVillage/props_/forestVillageObjects_stool.png");
        this.load.image(
            "outdoor_tables",
            "tilesets/forestVillage/props_/forestVillageObjects_outdoor_tables.png"
        );
        this.load.image("sign_post", "tilesets/fantasy/forest_/sign_post.png");
        this.load.image("bench", "tilesets/forestVillage/props_/forestVillageObjects_bench.png");
        this.load.image("table", "tilesets/forestVillage/props_/forestVillageObjects_table.png");
        this.load.image(
            "bench_long",
            "tilesets/forestVillage/props_/forestVillageObjects_bench_long.png"
        );
        this.load.image("sign_post_flipped", "tilesets/fantasy/forest_/sign_post_flipped.png");
        // The town quest board's notice board (#1165).
        this.load.image("quest_board", "tilesets/fantasy/forest_/quest_board.png");
        this.load.image("boulder", "tilesets/fantasy/forest_/forest_resources_boulder.png");
        this.load.image("arch", "tilesets/fantasy/forest_/forest_fencesAndWalls_arch.png");
        this.load.image("cloth_red", "tilesets/forestVillage/stalls_/cloth_red.png");

        this.load.spritesheet("home", "tilesets/forestVillage/buildings_/greenHouse_0_0.png", {
            frameWidth: 96,
            frameHeight: 96,
            margin: 16,
            spacing: 0,
        });
        this.load.spritesheet("greathall", "tilesets/forestVillage/buildings_/redHouse_3_0.png", {
            frameWidth: 112,
            frameHeight: 112,
            margin: 16,
            spacing: 0,
        });
        this.load.spritesheet("wells", "tilesets/forestVillage/wells.png", {
            frameWidth: 32,
            frameHeight: 48,
            margin: 0,
            spacing: 0,
        });
        this.load.spritesheet("furnace_lit", "spritesheets/furnace_lit.png", {
            frameWidth: 32,
            frameHeight: 48,
            margin: 0,
            spacing: 0,
        });
        this.load.spritesheet("fire", "spritesheets/fire.png", {
            frameWidth: 16,
            frameHeight: 32,
            margin: 0,
            spacing: 0,
        });
        this.load.spritesheet("fountain_flowing", "spritesheets/fountain_flowing.png", {
            frameWidth: 64,
            frameHeight: 80,
            margin: 0,
            spacing: 0,
        });
        this.load.spritesheet(
            "container_stacks",
            "tilesets/forestVillage/props_/forestVillageObjects_container_stacks.png",
            {
                frameWidth: 32,
                frameHeight: 32,
                margin: 0,
                spacing: 0,
            }
        );
        this.load.spritesheet("signs", "tilesets/fantasy/forest_/forest_resources_signs.png", {
            frameWidth: 16,
            frameHeight: 32,
            margin: 0,
            spacing: 0,
        });
        this.load.spritesheet(
            "containers",
            "tilesets/forestVillage/props_/forestVillageObjects_containers.png",
            {
                frameWidth: 16,
                frameHeight: 32,
                margin: 0,
                spacing: 0,
            }
        );
        this.load.spritesheet(
            "forest_bushes_rocks",
            "tilesets/fantasy/forest_/forest_resources_bushes_rocks_ores.png",
            {
                frameWidth: 16,
                frameHeight: 16,
                margin: 0,
                spacing: 0,
            }
        );
        this.load.spritesheet("stash", "tilesets/fantasy/forest_/stash.png", {
            frameWidth: 32,
            frameHeight: 32,
            margin: 0,
            spacing: 0,
        });
        this.load.spritesheet(
            "forest_trees",
            "tilesets/fantasy/forest_/forest_resources_trees.png",
            {
                frameWidth: 16,
                frameHeight: 32,
                margin: 0,
                spacing: 0,
            }
        );
        this.load.spritesheet("stallObjects", "tilesets/forestVillage/stallObjects_.png", {
            frameWidth: 16,
            frameHeight: 32,
            margin: 16,
            spacing: 0,
        });

        this.loadBiomeTilesets();

        // Special item world drops reuse their UI sprites from the loot pack.
        for (const special of SPECIAL_ITEMS) {
            this.load.image(specialTextureKey(special.id), `images/loot/misc/${special.icon}.png`);
        }

        // Sound effects live under public/audio, outside the graphics path.
        this.load.setPath("");
        for (const [key, { path }] of Object.entries(SFX)) {
            this.load.audio(key, path);
        }
    }

    /**
     * Tilesets for the biome maps. Each biome uses the same four sheets —
     * terrain, path, resources, and fences for the entrance gateway — which the
     * fantasy_ pack ships in an identical layout per biome, so the keys follow
     * one pattern: `<biome>Terrain` / `<biome>Path` / `<biome>Resources` /
     * `<biome>FencesAndWalls`.
     *
     * The maps themselves are *not* loaded here. At 300x300x5 layers they are
     * ~1MB of JSON each, and Phaser builds a Tile object per tile on parse —
     * pulling all three in at boot cost about fourteen seconds before the main
     * menu appeared, paid even by a player who never leaves town. BiomeScene
     * loads the one map it needs in its own `preload()` instead.
     *
     * The forest keys (`forestTerrain`, `forestPath`, `forestResources`,
     * `forestFencesAndWalls`) are already loaded above for the town map and are
     * deliberately not repeated — Phaser would warn about the duplicate key and
     * keep the first.
     */
    private loadBiomeTilesets(): void {
        for (const biome of ["desert", "tundra"] as const) {
            const dir = `tilesets/fantasy/${biome}_`;
            this.load.image(`${biome}Terrain`, `${dir}/${biome}_.png`);
            this.load.image(`${biome}Path`, `${dir}/${biome}Path_.png`);
            this.load.image(`${biome}Resources`, `${dir}/${biome}_ [resources].png`);
            this.load.image(`${biome}FencesAndWalls`, `${dir}/${biome}_ [fencesAndWalls].png`);
        }

        // Point-of-interest sheets the forest's cave entrance stamps in.
        for (const [key, file] of [
            ["caveCliff", "cave_ [cliff].png"],
            ["caveObjects", "caveObjects_.png"],
            ["caveStructures", "caveStructures_ [fountainPortalBridge].png"],
            ["poiSkulls", "skulls_.png"],
        ] as const) {
            this.load.image(key, `tilesets/cave_/${file}`);
        }
        // The Dune Wyrm arena's animated quicksand (desert POI).
        this.load.image("desertQuickSand", "tilesets/fantasy/desert_/quickSand_.png");

        // The same resource sheets again, as spritesheets. BiomeScene draws a
        // handful of prop tiles as individual sprites so they can sort against
        // the characters by their own y (see `updatePropOverlays`), and that
        // needs a frame index — which a plain `load.image` texture does not
        // have. The sheets are 192x160, so the duplicate costs very little.
        for (const biome of ["forest", "desert", "tundra"] as const) {
            this.load.spritesheet(
                `${biome}Props`,
                `tilesets/fantasy/${biome}_/${biome}_ [resources].png`,
                { frameWidth: 16, frameHeight: 16 }
            );
            // The entrance gateway's beam sorts the same way. 240x192.
            this.load.spritesheet(
                `${biome}FenceProps`,
                `tilesets/fantasy/${biome}_/${biome}_ [fencesAndWalls].png`,
                { frameWidth: 16, frameHeight: 16 }
            );
        }
    }

    create() {
        createAnimations(this);
        // Hand off to the main menu (React overlay) rather than the save picker:
        // toggleUi("menu") flips showUi to true and sets menu === "menu", which
        // UI.tsx renders. The menu's buttons drive navigation from here.
        store.dispatch(toggleUi("menu"));
        // SelectScene is the passive listener that starts BiomeScene once a
        // character is chosen (New Game -> character select, or Load). It has no
        // visuals, so starting it just shuts this scene down (clearing the splash
        // logo via shutdown()) and leaves the React menu overlay on top.
        this.scene.start("SelectScene");
    }

    shutdown(): void {
        // Clean up load event listeners
        this.load.off("progress");
        this.load.off("complete");

        // Release the splash objects added in preload(). Phaser does not destroy
        // GameObjects on scene SHUTDOWN, so drop them explicitly to avoid leaks.
        this.logo?.destroy();
        this.logo = undefined;
        this.progressBar?.destroy();
        this.progressBar = undefined;
    }
}
