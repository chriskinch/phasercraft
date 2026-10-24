import { Math as PhaserMath, type GameObjects, type Scene, type Time, type Tweens } from "phaser";
import type Enemy from "@entities/Enemy/Enemy";
import { playSfx } from "@services/sfx";
import type { DeathBlastAbilityDef } from "@/types/game";
import type { GameSceneLike } from "@/types/scene";
import type { AbilityHandle } from "./types";
import type { KillCredit } from "@entities/Enemy/death";
import { ENEMY_HIT_MINION } from "@entities/Minion/events";

// Enemy emits this on its own emitter when its health runs out (Enemy.update).
const ENEMY_DEAD = "enemy:dead";

export const DEATH_BLAST_FUSE_MS = 600;
// Kill credit for an enemy the blast finishes (#701).
const DEATH_BLAST_CREDIT: KillCredit = Object.freeze({ killer: "enemy", tags: ["death-blast"] });
// One shared ring texture per game, drawn once; each fuse shows it as an Image
// (no per-enemy Graphics: Phase 14 perf rule).
export const DEATH_BLAST_RING_KEY = "death-blast-ring";
const RING_RADIUS = 64;
const RING_LINE = 4;
const RING_COLOUR = 0xff5522;
// Half a flash cycle (fade out, then back in).
const RING_FLASH_MS = 100;

/** What one blast deals: `def.damage` × the exploder's own damage stat. */
export const deathBlastPower = (enemy: Enemy, def: DeathBlastAbilityDef): number =>
    Math.round((enemy.stats.damage ?? 0) * def.damage);

function ensureRingTexture(scene: Scene): void {
    if (scene.textures.exists(DEATH_BLAST_RING_KEY)) return;
    const size = (RING_RADIUS + RING_LINE) * 2;
    const g = scene.make.graphics({}, false);
    g.lineStyle(RING_LINE, RING_COLOUR, 1);
    g.strokeCircle(size / 2, size / 2, RING_RADIUS);
    g.generateTexture(DEATH_BLAST_RING_KEY, size, size);
    g.destroy();
}

/**
 * Hits everything within `def.radius` of (x, y) except the exploder: the
 * player through the normal `enemy:attack` path (defence, shield, cast
 * interrupt), plus `def.bane`; player minions through `hit()`, plus
 * `def.bane`; other live enemies through `hit()`. An enemy
 * this kills dies on its own next update like any other kill (loot, XP), so a
 * chained exploder starts its own fuse a frame later — never recursively.
 */
export function detonateDeathBlast(
    scene: GameSceneLike,
    enemy: Enemy,
    def: DeathBlastAbilityDef,
    x: number,
    y: number
): void {
    const power = deathBlastPower(enemy, def);
    const inRadius = (target: { x: number; y: number }): boolean =>
        PhaserMath.Distance.Between(x, y, target.x, target.y) <= def.radius;

    playSfx("explosion");

    const player = scene.player;
    if (player?.alive && inRadius(player)) {
        scene.events.emit("enemy:attack", power, "melee", enemy);
        if (def.bane) player.banes.apply(def.bane);
    }

    // Player minions (#731) in the blast: the same hit and bane, the hit
    // announced as ENEMY_HIT_MINION as the player's is as "enemy:attack".
    scene.allies?.within({ x, y }, def.radius).forEach((minion) => {
        minion.hit(power, enemy);
        scene.events.emit(ENEMY_HIT_MINION, power, "melee", enemy, minion);
        if (def.bane && minion.alive) minion.banes.apply(def.bane);
    });

    // Snapshot first: hits never remove from the group synchronously, but the
    // list must not shift under the loop if that ever changes.
    const others = (scene.enemies.getChildren() as Enemy[]).filter(
        (other) => other !== enemy && other.alive && inRadius(other)
    );
    others.forEach((other) => other.hit({ power, by: DEATH_BLAST_CREDIT }));
}

/**
 * deathBlast (#627): when the enemy dies, a ring flashes over the corpse for
 * the fuse, then it blasts the player and other enemies in `radius`. Fires at
 * most once per enemy. Cleanup (Enemy DESTROY or scene SHUTDOWN, even
 * mid-fuse) removes the fuse timer, the flash tween and the ring, and the
 * blast never goes off.
 */
export function attachDeathBlast(enemy: Enemy, def: DeathBlastAbilityDef): AbilityHandle {
    // Captured now: the enemy's `scene` can be gone by cleanup time.
    const scene = enemy.scene as GameSceneLike;
    let state: "armed" | "fusing" | "spent" = "armed";
    let fuse: Time.TimerEvent | null = null;
    let flash: Tweens.Tween | null = null;
    let ring: GameObjects.Image | null = null;

    const clearFuse = (): void => {
        fuse?.remove(false);
        fuse = null;
        flash?.remove();
        flash = null;
        ring?.destroy();
        ring = null;
    };

    function detonate(): void {
        if (state !== "fusing") return;
        state = "spent";
        const { x, y } = enemy;
        clearFuse();
        detonateDeathBlast(scene, enemy, def, x, y);
    }

    function onDeath(): void {
        if (state !== "armed") return;
        state = "fusing";
        enemy.off(ENEMY_DEAD, onDeath);

        ensureRingTexture(scene);
        const scale = def.radius / RING_RADIUS;
        // Squashed like the selection ring, so it reads as lying on the ground.
        ring = scene.add
            .image(enemy.x, enemy.y, DEATH_BLAST_RING_KEY)
            .setScale(scale, scale * 0.5)
            .setDepth(enemy.y);
        flash = scene.tweens.add({
            targets: ring,
            alpha: 0.2,
            duration: RING_FLASH_MS,
            yoyo: true,
            repeat: -1,
        });
        fuse = scene.time.delayedCall(def.fuse_ms ?? DEATH_BLAST_FUSE_MS, detonate);
    }

    enemy.on(ENEMY_DEAD, onDeath);

    return {
        kind: "deathBlast",
        cleanup: () => {
            state = "spent";
            enemy.off(ENEMY_DEAD, onDeath);
            clearFuse();
        },
    };
}
