import { GameObjects, Scene } from "phaser";
import store from "@store";
import { collectHaul } from "@store/gameReducer";
import type { BiomeId } from "./biomes";

// The death haul's satchel (#1164) in its biome: drawn where the player fell,
// collected by walking over it. It follows the store each frame, so a satchel
// dropped or cleared from the Progression tools appears and goes at once.

export const SATCHEL_PICKUP_RADIUS = 24;
// A death at the arrival spot drops the satchel this far off it, so the next
// trip in doesn't pick it up before the player has seen it.
export const SATCHEL_ARRIVAL_OFFSET = 32;

/**
 * Where a death at `fell` drops the satchel, kept off the arrival spot. A moved
 * satchel goes out the way the player fell (straight down when they died right
 * on the spot), or the nearest direction to that with open ground, so it never
 * lands in water or a wall.
 */
export function satchelSpot(
    fell: { x: number; y: number },
    arrival: { x: number; y: number },
    isOpen: (x: number, y: number) => boolean
): { x: number; y: number } {
    const dx = fell.x - arrival.x;
    const dy = fell.y - arrival.y;
    const d = Math.hypot(dx, dy);
    if (d > SATCHEL_PICKUP_RADIUS) return { x: fell.x, y: fell.y };
    const away = d > 0.5 ? Math.atan2(dy, dx) : Math.PI / 2;
    const at = (turn: number) => ({
        x: Math.round(arrival.x + Math.cos(away + turn) * SATCHEL_ARRIVAL_OFFSET),
        y: Math.round(arrival.y + Math.sin(away + turn) * SATCHEL_ARRIVAL_OFFSET),
    });
    for (const eighths of [0, 1, -1, 2, -2, 3, -3, 4]) {
        const spot = at((eighths * Math.PI) / 4);
        if (isOpen(spot.x, spot.y)) return spot;
    }
    return at(0);
}

// The biome's wide chest in grave green with a red-eyed skull clasp, one
// frame per biome so its ground shadow matches (spritesheets/haul-chest.png,
// cut from the biome [resources] sheets' large chest).
export const HAUL_CHEST_TEXTURE = "haul-chest";
export const HAUL_CHEST_FRAMES: Record<BiomeId, number> = { forest: 0, desert: 1, tundra: 2 };

export default class HaulSatchel {
    private scene: Scene;
    private biome: BiomeId;
    private sprite?: GameObjects.Image;
    private at = "";
    // A satchel that appears under the player (a test haul dropped at their
    // feet) waits until they step off it, so it isn't picked up at once.
    private armed = false;
    private cleaned = false;
    private depth: number;

    constructor(scene: Scene, biome: BiomeId, depth: number) {
        this.scene = scene;
        this.biome = biome;
        this.depth = depth;
    }

    /** Syncs with the store and collects the satchel when the player is on it. */
    update(player: { x: number; y: number }, alive: boolean): void {
        if (this.cleaned) return;
        const haul = store.getState().game.haul;
        const here = haul && haul.biome === this.biome ? haul : null;
        const key = here ? `${here.x},${here.y}` : "";
        const on =
            !!here && Math.hypot(player.x - here.x, player.y - here.y) <= SATCHEL_PICKUP_RADIUS;
        if (key !== this.at) {
            this.at = key;
            this.armed = !on;
            this.removeSprite();
            if (here) this.addSprite(here.x, here.y);
        }
        if (!here || !alive) return;
        if (!on) this.armed = true;
        else if (this.armed) store.dispatch(collectHaul());
    }

    private addSprite(x: number, y: number): void {
        this.sprite = this.scene.add
            .image(x, y, HAUL_CHEST_TEXTURE, HAUL_CHEST_FRAMES[this.biome] ?? 0)
            .setScale(2)
            .setDepth(this.depth);
    }

    private removeSprite(): void {
        this.sprite?.destroy();
        this.sprite = undefined;
    }

    /** Idempotent. */
    cleanup(): void {
        if (this.cleaned) return;
        this.cleaned = true;
        this.removeSprite();
    }
}
