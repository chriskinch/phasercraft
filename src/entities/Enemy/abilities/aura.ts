import { Math as PhaserMath, type GameObjects, type Scene } from "phaser";
import type Enemy from "@entities/Enemy/Enemy";
import type { AuraAbilityDef } from "@/types/game";
import type { GameSceneLike } from "@/types/scene";
import type { AbilityHandle } from "./types";

// One shared ring texture for every aura (Phase 14: no per-enemy Graphics). It
// is drawn once at a fixed size by a throwaway Graphics, and each aura shows it
// as an Image stretched to its own radius.
export const AURA_RING_TEXTURE = "enemy-aura-ring";
const RING_TEXTURE_SIZE = 128;
const RING_COLOUR = 0xb93f3c;
const RING_ALPHA = 0.35;
// Combat-text type (a COMBAT_COLOURS key) the tick shows as.
export const AURA_TEXT_TYPE = "magic";

function ensureRingTexture(scene: Scene): void {
    if (scene.textures.exists(AURA_RING_TEXTURE)) return;
    const half = RING_TEXTURE_SIZE / 2;
    const graphics = scene.make.graphics({}, false);
    graphics.fillStyle(0xffffff, 0.25).fillCircle(half, half, half - 2);
    graphics.lineStyle(2, 0xffffff, 1).strokeCircle(half, half, half - 2);
    graphics.generateTexture(AURA_RING_TEXTURE, RING_TEXTURE_SIZE, RING_TEXTURE_SIZE);
    graphics.destroy();
}

/** The faint ground ring, under the monster in the enemy's container. */
function addRing(enemy: Enemy, radius: number): GameObjects.Image {
    const scene = enemy.scene;
    ensureRingTexture(scene);
    // Adding it to the container takes it off the scene's display list.
    const ring = scene.add.image(0, 0, AURA_RING_TEXTURE);
    ring.setDisplaySize(radius * 2, radius * 2);
    ring.setTint(RING_COLOUR);
    ring.setAlpha(RING_ALPHA);
    enemy.addAt(ring, 0);
    return ring;
}

/**
 * aura (#626): every `intervalMs` (scene clock, pause-aware), if the player is
 * alive and within `radius` of the enemy, `damage` lands on them — through
 * Player.takeDamage like a bane tick (no mitigation, retaliation or cast
 * interrupt) — and `bane`, if any, is applied (refreshing, never stacking).
 * Player minions in the radius (#731) take the same, through their own
 * takeDamage and banes.
 * Shows a faint ring of that radius. Stops, and the ring goes, on the enemy's
 * death (`enemy:dead`) or on cleanup (despawn/DESTROY/SHUTDOWN).
 */
export function attachAura(enemy: Enemy, def: AuraAbilityDef): AbilityHandle {
    const scene = enemy.scene as GameSceneLike;
    const events = scene.events;
    let released = false;

    const ring = addRing(enemy, def.radius);

    const tick = (): void => {
        if (released) return;
        if (!enemy.alive) return release();
        const player = scene.player;
        if (
            player?.alive &&
            PhaserMath.Distance.Between(enemy.x, enemy.y, player.x, player.y) <= def.radius
        ) {
            player.takeDamage(def.damage, AURA_TEXT_TYPE);
            if (def.bane) player.banes.apply(def.bane);
        }
        // Player minions (#731) in the ring take the same tick and bane.
        scene.allies?.within(enemy, def.radius).forEach((minion) => {
            minion.takeDamage(def.damage, AURA_TEXT_TYPE, enemy);
            if (def.bane && minion.alive) minion.banes.apply(def.bane);
        });
    };

    const timer = scene.time.addEvent({ delay: def.intervalMs, callback: tick, loop: true });

    const onEnemyDead = (dead: Enemy): void => {
        if (dead === enemy) release();
    };
    events.on("enemy:dead", onEnemyDead);

    function release(): void {
        if (released) return;
        released = true;
        timer.remove();
        events.off("enemy:dead", onEnemyDead);
        // A container destroys its children, so the ring may already be gone.
        if (ring.scene) ring.destroy();
    }

    return { kind: "aura", cleanup: release };
}
