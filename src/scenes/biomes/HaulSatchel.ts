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

/** Where a death at `fell` drops the satchel, kept off the arrival spot. */
export function satchelSpot(
    fell: { x: number; y: number },
    arrival: { x: number; y: number }
): { x: number; y: number } {
    const dx = fell.x - arrival.x;
    const dy = fell.y - arrival.y;
    const d = Math.hypot(dx, dy);
    if (d > SATCHEL_PICKUP_RADIUS) return { x: fell.x, y: fell.y };
    // Straight down from the arrival spot when the death is right on it.
    const ux = d > 0.5 ? dx / d : 0;
    const uy = d > 0.5 ? dy / d : 1;
    return {
        x: Math.round(arrival.x + ux * SATCHEL_ARRIVAL_OFFSET),
        y: Math.round(arrival.y + uy * SATCHEL_ARRIVAL_OFFSET),
    };
}
const TEXTURE = "haul-satchel";
// Placeholder pixel art until the satchel gets its own sprite.
const SACK = 0x8b5a2b;
const SACK_DARK = 0x5c3a1a;
const TIE = 0xe8c36a;

function ensureTexture(scene: Scene): void {
    if (scene.textures.exists(TEXTURE)) return;
    const g = scene.make.graphics({ x: 0, y: 0 }, false);
    g.fillStyle(0x000000, 1).fillRect(3, 5, 12, 11).fillRect(5, 3, 8, 3).fillRect(4, 15, 10, 2);
    g.fillStyle(SACK, 1).fillRect(4, 6, 10, 9).fillRect(6, 4, 6, 2);
    g.fillStyle(SACK_DARK, 1).fillRect(4, 12, 10, 3);
    g.fillStyle(TIE, 1).fillRect(5, 6, 8, 1);
    g.generateTexture(TEXTURE, 18, 18);
    g.destroy();
}

export default class HaulSatchel {
    private scene: Scene;
    private biome: BiomeId;
    private sprite?: GameObjects.Image;
    private bob?: Phaser.Tweens.Tween;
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
        ensureTexture(scene);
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
        this.sprite = this.scene.add.image(x, y, TEXTURE).setScale(2).setDepth(this.depth);
        this.bob = this.scene.tweens.add({
            targets: this.sprite,
            y: y - 3,
            duration: 700,
            yoyo: true,
            repeat: -1,
            ease: "Sine.easeInOut",
        });
    }

    private removeSprite(): void {
        this.bob?.remove();
        this.bob = undefined;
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
