import type { GameObjects, Scene, Time, Tweens } from "phaser";
import type Enemy from "@entities/Enemy/Enemy";
import { playSfx } from "@services/sfx";
import type { GameSceneLike } from "@/types/scene";
import {
    TRIAL_BOSS,
    inNukeRadius,
    nukePower,
    nukeTelegraph,
    type TrialNukeConfig,
} from "@config/trialBoss";

// The ascension trial boss's one ability (docs/specs/ascension.md, step 6): a
// big spell nuke that charges slowly on the scene clock and blasts everything
// within `radius` of the boss when full, then starts charging again.
// Telegraphed by a ground ring at the blast radius that fills as it charges
// (flashing in the last `warning_ms`) and a charge bar over the boss.
// Not a config/enemies/ ability kind: it is the trial boss's alone.

// Shared textures, drawn once per game by a throwaway Graphics (as aura/deathBlast).
export const NUKE_RING_TEXTURE = "trial-nuke-ring";
export const NUKE_FILL_TEXTURE = "trial-nuke-fill";
const TEXTURE_SIZE = 128;
const NUKE_COLOUR = 0xb04cff;
const WARNING_COLOUR = 0xff3b3b;
const RING_ALPHA = 0.8;
const FILL_ALPHA = 0.25;
// Charge bar, in the boss container's local (unscaled) px, above its health bar.
const BAR_WIDTH = 28;
const BAR_HEIGHT = 3;
const BAR_Y = -36;
// Half a warning flash cycle.
const FLASH_MS = 150;
const BLAST_MS = 400;
// Combat type of the blast: a spell, so it does not break a channelled cast.
export const NUKE_ATTACK_TYPE = "ranged";

export interface TrialNukeHandle {
    /** Redraws the telegraph from the charge timer. Called from the boss's update. */
    update(): void;
    /** Idempotent: removes the timer, the telegraph and any blast in flight. */
    cleanup(): void;
}

function ensureTextures(scene: Scene): void {
    const half = TEXTURE_SIZE / 2;
    if (!scene.textures.exists(NUKE_RING_TEXTURE)) {
        const g = scene.make.graphics({}, false);
        g.lineStyle(3, 0xffffff, 1).strokeCircle(half, half, half - 2);
        g.generateTexture(NUKE_RING_TEXTURE, TEXTURE_SIZE, TEXTURE_SIZE);
        g.destroy();
    }
    if (!scene.textures.exists(NUKE_FILL_TEXTURE)) {
        const g = scene.make.graphics({}, false);
        g.fillStyle(0xffffff, 1).fillCircle(half, half, half - 2);
        g.generateTexture(NUKE_FILL_TEXTURE, TEXTURE_SIZE, TEXTURE_SIZE);
        g.destroy();
    }
}

/**
 * Starts the boss's nuke charging. The charge is a looped `scene.time` event
 * (pause-aware), so the blast lands every `charge_ms`; the telegraph reads its
 * elapsed time each frame. Blasts the player through the normal `enemy:attack`
 * path (defence, shield) when they are inside the radius; outside, nothing.
 */
export function attachTrialNuke(
    enemy: Enemy,
    nuke: TrialNukeConfig = TRIAL_BOSS.nuke
): TrialNukeHandle {
    // Captured now: the enemy's `scene` can be gone by cleanup time.
    const scene = enemy.scene as GameSceneLike;
    let released = false;
    let blast: GameObjects.Image | null = null;
    let blastTween: Tweens.Tween | null = null;

    ensureTextures(scene);
    // Container children are drawn at the boss's scale; size them in world px.
    const scale = enemy.scaleX || 1;
    const diameter = (nuke.radius * 2) / scale;
    const ring = scene.add
        .image(0, 0, NUKE_RING_TEXTURE)
        .setDisplaySize(diameter, diameter)
        .setTint(NUKE_COLOUR)
        .setAlpha(RING_ALPHA);
    const fill = scene.add
        .image(0, 0, NUKE_FILL_TEXTURE)
        .setDisplaySize(0, 0)
        .setTint(NUKE_COLOUR)
        .setAlpha(FILL_ALPHA);
    const barBack = scene.add
        .rectangle(-BAR_WIDTH / 2, BAR_Y, BAR_WIDTH, BAR_HEIGHT, 0x000000, 0.6)
        .setOrigin(0, 0.5);
    const bar = scene.add
        .rectangle(-BAR_WIDTH / 2, BAR_Y, BAR_WIDTH, BAR_HEIGHT, NUKE_COLOUR, 1)
        .setOrigin(0, 0.5)
        .setScale(0, 1);
    // Ground ring and fill under the monster; the bar over it.
    enemy.addAt(fill, 0);
    enemy.addAt(ring, 0);
    enemy.add([barBack, bar]);

    const detonate = (): void => {
        if (released) return;
        if (!enemy.alive) return release();
        playSfx("explosion");
        showBlast();
        const player = scene.player;
        if (player?.alive && inNukeRadius(enemy, player, nuke.radius)) {
            scene.events.emit(
                "enemy:attack",
                nukePower(enemy.stats.damage, nuke),
                NUKE_ATTACK_TYPE,
                enemy
            );
        }
    };

    const timer: Time.TimerEvent = scene.time.addEvent({
        delay: nuke.charge_ms,
        loop: true,
        callback: detonate,
    });

    // A burst the size of the blast, fading out where the boss stood.
    function showBlast(): void {
        clearBlast();
        blast = scene.add
            .image(enemy.x, enemy.y, NUKE_FILL_TEXTURE)
            .setDisplaySize(nuke.radius * 2, nuke.radius * 2)
            .setTint(NUKE_COLOUR)
            .setAlpha(0.7)
            .setDepth(enemy.y + 1);
        blastTween = scene.tweens.add({
            targets: blast,
            alpha: 0,
            duration: BLAST_MS,
            onComplete: clearBlast,
        });
    }

    function clearBlast(): void {
        blastTween?.remove();
        blastTween = null;
        blast?.destroy();
        blast = null;
    }

    function update(): void {
        if (released) return;
        if (!enemy.alive) return release();
        const elapsed = timer.getElapsed();
        const { progress, fillRadius, warning } = nukeTelegraph(elapsed, nuke);
        const fillSize = (fillRadius * 2) / scale;
        fill.setDisplaySize(fillSize, fillSize);
        bar.setScale(progress, 1);
        const colour = warning ? WARNING_COLOUR : NUKE_COLOUR;
        bar.setFillStyle(colour, 1);
        ring.setTint(colour);
        fill.setTint(colour);
        // Flash the ring in the warning window.
        ring.setAlpha(warning && Math.floor(elapsed / FLASH_MS) % 2 === 1 ? 0.2 : RING_ALPHA);
    }

    function release(): void {
        if (released) return;
        released = true;
        timer.remove();
        clearBlast();
        // A container destroys its children, so these may already be gone.
        [ring, fill, barBack, bar].forEach((part) => {
            if (part.scene) part.destroy();
        });
    }

    return { update, cleanup: release };
}
