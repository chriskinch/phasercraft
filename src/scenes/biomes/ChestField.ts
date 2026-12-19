import { Scenes } from "phaser";
import type { Physics, Scene } from "phaser";
import store from "@store";
import mapStateToData from "@helpers/mapStateToData";
import { clearPoiRequest, setPoiPrompt, type PoiPrompt } from "@store/runtimeReducer";
import Chest, { type ChestBase } from "@entities/Chest/Chest";
import type { ShoreGrid } from "@helpers/shoreCollision";
import { dropLoot } from "@entities/Loot/dropLoot";
import { chestLoot, chestSpecies, type ChestPlacement } from "@/lib/chestLoot";
import type { EnemyType } from "@/types/game";

// How close (in tiles, feet to the chest's base) the player must stand for
// the Open button to show.
export const CHEST_REACH_TILES = 1;

export interface ChestFieldPlayer {
    x: number;
    y: number;
    height: number;
    alive: boolean;
}

export interface ChestFieldOptions {
    scene: Scene;
    placements: readonly ChestPlacement[];
    // The biome's `[resources]` spritesheet key.
    texture: string;
    // World px per map tile.
    tileSize: number;
    player: () => ChestFieldPlayer;
    // Blocks every chest's base row for the player and enemies (see
    // `chestGrid`). Called once, with all the area's chests.
    collide: (bases: readonly ChestBase[]) => Physics.Arcade.Collider[];
    difficultyAt: (point: { x: number; y: number }) => number;
    // The area's creatures: a chest rolls its loot as one of them.
    pool: readonly EnemyType[];
    random?: () => number;
}

/**
 * The map cells, `cols` × `rows` of `tileSize` world px, that chest bases
 * cover: BiomeScene turns them into a hidden colliding tile layer.
 */
export function chestGrid(
    bases: readonly ChestBase[],
    tileSize: number,
    cols: number,
    rows: number
): ShoreGrid {
    const cells = new Array<boolean>(cols * rows).fill(false);
    for (const { x, y, width, height } of bases) {
        const x0 = Math.max(0, Math.floor(x / tileSize));
        const y0 = Math.max(0, Math.floor(y / tileSize));
        const x1 = Math.min(cols, Math.ceil((x + width) / tileSize));
        const y1 = Math.min(rows, Math.ceil((y + height) / tileSize));
        for (let cy = y0; cy < y1; cy++) {
            for (let cx = x0; cx < x1; cx++) cells[cy * cols + cx] = true;
        }
    }
    return { cols, rows, cells };
}

/**
 * The area's chests for this run (#1097). Standing beside a closed chest
 * shows the shared POI action button ("Open"); a tap opens it, once, and its
 * loot spills through the drop pipeline. Opened chests stay open until the
 * area is left, and a new visit rebuilds them closed.
 */
class ChestField {
    readonly chests: Chest[];
    private readonly options: ChestFieldOptions;
    private colliders: Physics.Arcade.Collider[];
    private prompt: PoiPrompt | null = null;
    private unsubscribe?: () => void;
    private released = false;

    constructor(options: ChestFieldOptions) {
        this.options = options;
        const { scene, placements, texture, tileSize } = options;
        this.chests = placements.map(
            (placement) => new Chest({ scene, ...placement, texture, tileSize })
        );
        if (!this.chests.length) {
            this.colliders = [];
            return;
        }
        this.colliders = options.collide(this.chests.map((chest) => chest.base));

        this.unsubscribe = mapStateToData(
            "poiRequest",
            (request) => this.onRequest(request as string | null),
            { slice: "runtime", init: false }
        );
        // After the camera scrolls, so the button sits on what was just drawn.
        scene.events.on(Scenes.Events.RENDER, this.publish, this);
    }

    /** The closed chest within reach of the player's feet, if any. */
    reachable(): Chest | null {
        const player = this.options.player();
        if (!player.alive) return null;
        const reach = CHEST_REACH_TILES * this.options.tileSize;
        const feet = { x: player.x, y: player.y + player.height / 2 };
        let best: Chest | null = null;
        let bestDistance = Infinity;
        for (const chest of this.chests) {
            if (chest.opened) continue;
            const { x, y, width, height } = chest.base;
            const dx = Math.max(x - feet.x, 0, feet.x - (x + width));
            const dy = Math.max(y - feet.y, 0, feet.y - (y + height));
            const distance = Math.hypot(dx, dy);
            if (distance <= reach && distance < bestDistance) {
                best = chest;
                bestDistance = distance;
            }
        }
        return best;
    }

    /** Opens `chest` and spills its loot. False if it was already open. */
    open(chest: Chest): boolean {
        if (!chest.open()) return false;
        const { difficultyAt, pool, random = Math.random, scene } = this.options;
        const at = chest.lootPoint;
        const difficulty = difficultyAt(at);
        const loot = chestLoot(chest.size, chestSpecies(pool, random), difficulty, random);
        dropLoot(
            loot.loot_table,
            {
                scene,
                ...at,
                species: loot.species,
                boss: loot.boss,
                difficulty,
                tier: loot.tier,
                coin_multiplier: loot.coin_multiplier,
            },
            random
        );
        this.publish();
        return true;
    }

    // The Open button was tapped: open that chest if the player still stands
    // beside it. A stale tap (moved away, already open) is dropped.
    private onRequest(request: string | null): void {
        if (!request) return;
        store.dispatch(clearPoiRequest());
        const chest = this.reachable();
        if (chest?.id === request) this.open(chest);
    }

    private currentPrompt(): PoiPrompt | null {
        const chest = this.reachable();
        if (!chest) return null;
        const cam = this.options.scene.cameras.main;
        const { x, y, width } = chest.base;
        // Above the lid, which stands one tile over the base.
        const top = y - this.options.tileSize * 1.5;
        return {
            poi: chest.id,
            label: "Open",
            x: Math.round((x + width / 2 - cam.worldView.x) * cam.zoom + cam.x),
            y: Math.round((top - cam.worldView.y) * cam.zoom + cam.y),
        };
    }

    /** Publishes the Open button when it appears, moves or goes. */
    publish(): void {
        if (this.released) return;
        const next = this.currentPrompt();
        const prev = this.prompt;
        if (
            prev === next ||
            (prev && next && prev.poi === next.poi && prev.x === next.x && prev.y === next.y)
        )
            return;
        this.prompt = next;
        store.dispatch(setPoiPrompt(next));
    }

    /** Idempotent: releases colliders, the subscription, the button and chests. */
    cleanup(): void {
        if (this.released) return;
        this.released = true;
        const { scene } = this.options;
        scene.events?.off(Scenes.Events.RENDER, this.publish, this);
        this.unsubscribe?.();
        this.unsubscribe = undefined;
        this.colliders.forEach((collider) => scene.physics?.world?.removeCollider(collider));
        this.colliders = [];
        if (this.prompt) {
            this.prompt = null;
            store.dispatch(setPoiPrompt(null));
        }
        this.chests.forEach((chest) => chest.cleanup());
    }
}

export default ChestField;
