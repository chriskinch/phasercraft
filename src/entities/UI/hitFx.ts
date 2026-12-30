import { TintModes, type GameObjects, type Scene } from "phaser";

// Hit feedback (#1226): when a telegraphed move connects, its target flashes
// white twice, pixel shards and a ring burst from the contact point, and the
// view shakes briefly. No text. Every effect is logged so Combat lab can check
// them; the log keeps the last 32.

export interface HitFxEntry {
    kind: "flash" | "burst";
    target: "player";
}

const LOG_LIMIT = 32;
let log: HitFxEntry[] = [];

/** Every hit effect since the last clearHitFxLog(), oldest first. */
export const hitFxLog = (): HitFxEntry[] => [...log];

export const clearHitFxLog = (): void => {
    log = [];
};

/** The flash is on during each of these spans, in ms from the hit. */
const FLASH_SPANS = [
    [0, 110],
    [200, 310],
] as const;
const SHARDS = 10;
const SHARD_SIZE = 4;
const SHARD_COLOURS = [0xffd23f, 0xffffff];
const SHARD_REACH = { x: 23, y: 17 };
const SHARD_MS = 420;
const RING_RADIUS = 14;
const RING_MS = 300;
// The view's jolt, in px, over SHAKE_MS. Fixed steps rather than Phaser's camera
// shake: that one draws from Math.random, so a hit would change later rolls in a
// seeded run (the perf replays).
const SHAKE_MS = 100;
const SHAKE_STEPS = [
    [-2, 1],
    [2, -1],
    [-1, 1],
] as const;
// How far from the body's centre toward the attacker the burst sits, in px.
const CONTACT_OFFSET = 8;

/** Plays a hit on the player: `sprite` is theirs, a child of `holder`; `from` is where it came from. */
export function playHitFx(
    scene: Scene,
    holder: GameObjects.Container,
    sprite: GameObjects.Sprite,
    from: { x: number; y: number }
): void {
    const played: HitFxEntry[] = [
        { kind: "flash", target: "player" },
        { kind: "burst", target: "player" },
    ];
    log = [...log, ...played].slice(-LOG_LIMIT);
    if (!scene.add || !scene.tweens) return;
    flash(scene, holder, sprite);
    const angle = Math.atan2(from.y - holder.y, from.x - holder.x);
    burst(
        scene,
        holder.x + sprite.x + Math.cos(angle) * CONTACT_OFFSET,
        holder.y + sprite.y + Math.sin(angle) * CONTACT_OFFSET,
        holder.depth + 1
    );
    shake(scene);
}

// A white copy of the sprite laid over it, so the sprite's own tint (Enrage,
// Power Infusion) is never touched.
function flash(scene: Scene, holder: GameObjects.Container, sprite: GameObjects.Sprite): void {
    const white = scene.add
        .sprite(sprite.x, sprite.y, sprite.texture.key, sprite.frame.name)
        .setScale(sprite.scaleX, sprite.scaleY)
        .setTint(0xffffff)
        .setTintMode(TintModes.FILL);
    holder.addAt(white, holder.getIndex(sprite) + 1);
    const end = FLASH_SPANS[FLASH_SPANS.length - 1]![1];
    const show = (ms: number): void => {
        // The target may be gone (and its copy with it) before the flash ends.
        if (!white.active || !sprite.active) return;
        white.setTexture(sprite.texture.key, sprite.frame.name).setFlipX(sprite.flipX);
        white.setVisible(FLASH_SPANS.some(([on, off]) => ms >= on && ms < off));
    };
    show(0);
    scene.tweens.addCounter({
        from: 0,
        to: end,
        duration: end,
        onUpdate: (tween) => show(tween.getValue() ?? end),
        onComplete: () => white.destroy(),
    });
}

// Nudges what the camera follows; the view goes with it, and comes back.
function shake(scene: Scene): void {
    const camera = scene.cameras?.main;
    if (!camera) return;
    scene.tweens.addCounter({
        from: 0,
        to: SHAKE_STEPS.length,
        duration: SHAKE_MS,
        onUpdate: (tween) => {
            const [x, y] = SHAKE_STEPS[Math.floor(tween.getValue() ?? 0)] ?? [0, 0];
            camera.setFollowOffset(x, y);
        },
        onComplete: () => camera.setFollowOffset(0, 0),
    });
}

function burst(scene: Scene, x: number, y: number, depth: number): void {
    for (let n = 0; n < SHARDS; n++) {
        const a = (n / SHARDS) * Math.PI * 2;
        const shard = scene.add
            .rectangle(x, y, SHARD_SIZE, SHARD_SIZE, SHARD_COLOURS[n % 2])
            .setDepth(depth);
        scene.tweens.add({
            targets: shard,
            x: x + Math.cos(a) * SHARD_REACH.x,
            y: y + Math.sin(a) * SHARD_REACH.y,
            duration: SHARD_MS,
            ease: "Quad.easeOut",
            onComplete: () => shard.destroy(),
        });
        // Solid at first, fading only toward the end.
        scene.tweens.add({ targets: shard, alpha: 0, duration: SHARD_MS, ease: "Quad.easeIn" });
    }
    const ring = scene.add
        .circle(x, y, RING_RADIUS)
        .setStrokeStyle(2, 0xffffff)
        .setScale(0.3)
        .setDepth(depth);
    scene.tweens.add({
        targets: ring,
        scale: 1.6,
        alpha: 0,
        duration: RING_MS,
        ease: "Quad.easeOut",
        onComplete: () => ring.destroy(),
    });
}
