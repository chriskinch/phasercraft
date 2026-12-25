import type { Scene } from "phaser";

// Dash dust (#1207): a small puff of square pixels at the feet when a dash
// kicks off, and a smaller one where it lands. Every puff is logged (world px,
// at the feet) so Combat lab can check them; the log keeps the last 32.

export type DustKind = "start" | "end";

export interface DustPuff {
    kind: DustKind;
    x: number;
    y: number;
}

const LOG_LIMIT = 32;
const log: DustPuff[] = [];

/** Every puff since the last clearDustLog(), oldest first. */
export const dustLog = (): DustPuff[] => log.map((puff) => ({ ...puff }));

export const clearDustLog = (): void => {
    log.length = 0;
};

/** Pale earth tones that read on grass, sand and snow. */
const COLOURS = [0xf2ead8, 0xd8c8a8, 0xffffff];
/** Game px per dust pixel: one art pixel at the hero's scale. */
const PIXEL = 2;
const LIFE_MS = 320;

/**
 * Puffs dust at the feet (`x`, `y`). `back` is the unit direction to throw it
 * (behind the dash for a kick-off); a landing puff spreads to both sides.
 */
export function puffDust(
    scene: Scene,
    kind: DustKind,
    x: number,
    y: number,
    back: { x: number; y: number },
    depth: number
): void {
    log.push({ kind, x, y });
    if (log.length > LOG_LIMIT) log.shift();
    if (!scene.add || !scene.tweens) return;
    const count = kind === "start" ? 8 : 6;
    for (let n = 0; n < count; n++) {
        const side = kind === "end" ? (n % 2 ? 1 : -1) : 1;
        const spread = (n / count - 0.5) * 0.9;
        const dx = (kind === "start" ? back.x : side) - back.y * spread;
        const dy = (kind === "start" ? back.y : 0) + back.x * spread * 0.5;
        const reach = (kind === "start" ? 16 : 10) + (n % 3) * 5;
        const size = PIXEL * (n % 3 === 0 ? 3 : 2);
        const dot = scene.add
            .rectangle(x, y - 1, size, size, COLOURS[n % COLOURS.length])
            .setDepth(depth);
        scene.tweens.add({
            targets: dot,
            x: x + dx * reach,
            y: y - 1 + dy * reach - 3 - (n % 2) * 2,
            duration: LIFE_MS + (n % 3) * 40,
            ease: "Quad.easeOut",
            onComplete: () => dot.destroy(),
        });
        // Solid at first, fading only toward the end.
        scene.tweens.add({
            targets: dot,
            alpha: 0,
            duration: LIFE_MS + (n % 3) * 40,
            ease: "Quad.easeIn",
        });
    }
}
