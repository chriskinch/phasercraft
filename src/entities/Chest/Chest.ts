import type { GameObjects, Scene } from "phaser";
import type { ChestSize } from "@/lib/chestLoot";

// Frames on the biome's `[resources]` sheet (16px tiles, 12 columns): the lid
// row above the base row, left to right. Small chests are one tile wide, large
// ones two.
export const CHEST_FRAMES: Record<ChestSize, { closed: number[][]; open: number[][] }> = {
    small: { closed: [[61], [73]], open: [[62], [74]] },
    large: {
        closed: [
            [63, 64],
            [75, 76],
        ],
        open: [
            [65, 66],
            [77, 78],
        ],
    },
};

/** A chest's base row in world px: what blocks movement. */
export interface ChestBase {
    x: number;
    y: number;
    width: number;
    height: number;
}

export interface ChestOptions {
    scene: Scene;
    id: string;
    size: ChestSize;
    // Top-left of the chest's base tile row, in world px.
    x: number;
    y: number;
    // The biome's `[resources]` spritesheet key (e.g. `forestProps`).
    texture: string;
    // World px per sheet tile: map tile size × map scale.
    tileSize: number;
}

/**
 * A chest (#1097): its lid and base drawn from the resources sheet, sorted by
 * its base like any standing prop. The base row blocks the player and enemies,
 * but as tiles BiomeScene marks solid, not a body of its own: Arcade never
 * separates two immovable bodies, and the player's body is immovable, so a
 * static body here let the player walk straight through. `open()` swaps to the
 * open frames once; BiomeScene decides when and spills the loot.
 */
class Chest {
    readonly id: string;
    readonly size: ChestSize;
    // The base row in world px: the collision footprint.
    readonly base: ChestBase;
    private readonly tiles: GameObjects.Image[];
    private _opened = false;
    private released = false;

    constructor({ scene, id, size, x, y, texture, tileSize }: ChestOptions) {
        this.id = id;
        this.size = size;
        const frames = CHEST_FRAMES[size].closed;
        const width = (frames[0]?.length ?? 1) * tileSize;
        this.base = { x, y, width, height: tileSize };
        // Sorts at the base row's bottom edge, like a prop tile (tileGroundDepth).
        const depth = y + tileSize;
        this.tiles = frames.flatMap((row, r) =>
            row.map((frame, c) =>
                scene.add
                    .image(x + c * tileSize, y + (r - 1) * tileSize, texture, frame)
                    .setOrigin(0, 0)
                    .setScale(tileSize / 16)
                    .setDepth(depth)
            )
        );
    }

    get opened(): boolean {
        return this._opened;
    }

    /** Swaps to the open frames. False if already open (a chest opens once). */
    open(): boolean {
        if (this._opened || this.released) return false;
        this._opened = true;
        CHEST_FRAMES[this.size].open.flat().forEach((frame, i) => this.tiles[i]?.setFrame(frame));
        return true;
    }

    /** Where its loot spills: just in front of the base. */
    get lootPoint(): { x: number; y: number } {
        return { x: this.base.x + this.base.width / 2, y: this.base.y + this.base.height };
    }

    /** Idempotent: destroys its images. */
    cleanup(): void {
        if (this.released) return;
        this.released = true;
        this.tiles.forEach((tile) => tile.destroy());
    }
}

export default Chest;
