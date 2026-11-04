import type { GameSceneLike } from "@/types/scene";
import { FONTS, pixelFontSize } from "@config/fonts";
import type { GameObjects, Scene, Tweens } from "phaser";
import type Player from "@entities/Player/Player";

const GOLD = 0xffd36b;
const IVORY = 0xfff5c8;
const CAST_HALO_Y = -33;
const CAST_HALO_RADIUS = 9;
const CAST_RING_GAPS = new Set([7, 20, 36, 49, 58]);
const CAST_RUNE_POINTS = [
    [0, -4],
    [1, -1],
    [4, 0],
    [1, 1],
    [0, 4],
    [-1, 1],
    [-4, 0],
    [-1, -1],
] as const;

// Layered pixel light: a full, bright upper sun with a rounded translucent
// lower arc. A faint amber fringe adds volume without a flat base or tail.
const SUN_PIXELS = (() => {
    const pixels: { x: number; y: number; colour: number; alpha: number }[] = [];
    for (let y = -42; y <= 38; y += 2) {
        for (let x = -54; x <= 54; x += 2) {
            const d = Math.hypot(x / 44, y / (y < 0 ? 34 : 30));
            const halo = Math.max(0, 1 - Math.hypot(x / 54, y / (y < 0 ? 42 : 38)));
            const body = Math.max(0, Math.min(1, (1 - d) / 0.24));
            const alpha = body + halo * halo * 0.28 * (1 - body);
            if (alpha < 0.005) continue;
            const mix = Math.max(0, Math.min(1, (d - 0.5) / 0.35));
            pixels.push({
                x,
                y,
                colour: 0xff0000 | (Math.round(245 - 34 * mix) << 8) | Math.round(200 - 93 * mix),
                alpha,
            });
        }
    }
    return pixels;
})();

const CAST_GROUND = (() => {
    const pixels: { x: number; y: number; alpha: number }[] = [];
    for (let y = -16; y <= 16; y += 2) {
        for (let x = -42; x <= 42; x += 2) {
            const d = Math.hypot(x / 40, y / 15);
            // Stable pixel variation keeps the floor light from reading as a smooth decal.
            const texture = 0.7 + ((((x * 73) ^ (y * 151)) >>> 0) % 7) * 0.1;
            const alpha =
                (Math.max(0, 1 - d) * 0.06 + Math.max(0, 1 - Math.abs(d - 0.75) / 0.25) * 0.14) *
                texture;
            if (alpha > 0.005) pixels.push({ x, y, alpha });
        }
    }
    return pixels;
})();

// Owned by SecondDawn, which propagates destroy/shutdown/death cleanup.
// Both layers move with the player. The sun sits behind the unchanged hero.
export default class SecondDawnVfx {
    private back: GameObjects.Graphics;
    private front: GameObjects.Graphics;
    private label: GameObjects.BitmapText;
    private tweens: Tweens.Tween[] = [];
    private stopped = false;
    private labelBelow = false;
    private state = { cast: 0, burst: 0 };

    constructor(
        private scene: Scene,
        private player: Player
    ) {
        this.back = scene.add.graphics();
        this.front = scene.add.graphics();
        player.addAt(this.back, 0);
        player.add(this.front);
        this.label = scene.add
            .bitmapText(0, -56, FONTS.outline, "", pixelFontSize(2))
            .setOrigin(0.5)
            .setTint(0x8fef70)
            .setVisible(false)
            .setDepth((scene as GameSceneLike).depth_group.UI - 1);
        this.tweens.push(
            scene.tweens.add({
                targets: this.state,
                cast: 1,
                duration: 300,
                onUpdate: () => this.drawArmed(),
            })
        );
        this.drawArmed();
    }

    private ring(g: GameObjects.Graphics, alpha: number, broken = false, expansion = 0): void {
        if (broken) {
            this.shatteredRing(alpha, expansion / 12);
            return;
        }
        const rx = 32 + expansion,
            ry = 10 + expansion * 0.25;
        const steps = 64;
        for (let i = 0; i < steps; i++) {
            const a = (i / steps) * Math.PI * 2,
                b = ((i + 1) / steps) * Math.PI * 2;
            const layer = Math.sin((a + b) / 2) < 0 ? this.back : g;
            for (const [width, colour, strength] of [
                [4, GOLD, 0.25],
                [1, IVORY, 1],
            ]) {
                // Leave irregular breaks in the bright core; the warm rim stays continuous.
                if (colour === IVORY && CAST_RING_GAPS.has(i)) continue;
                layer.lineStyle(width, colour, alpha * strength);
                layer.lineBetween(
                    Math.round(Math.cos(a) * rx),
                    30 + Math.round(Math.sin(a) * ry),
                    Math.round(Math.cos(b) * rx),
                    30 + Math.round(Math.sin(b) * ry)
                );
            }
        }
    }

    private shatteredRing(alpha: number, t: number): void {
        const pieces = [
            [0.08, 0.65, 0],
            [0.95, 1.5, 3],
            [1.9, 2.26, -1],
            [2.72, 3.2, 2],
            [3.6, 4.02, 0],
            [4.4, 4.85, 4],
            [5.25, 5.78, 1],
        ];
        pieces.forEach(([start, end, offset], i) => {
            const g = Math.sin((start + end) / 2) < 0 ? this.back : this.front;
            const rx = 33 + offset + t * (9 + (i % 3) * 3);
            const ry = 11 + t * 3;
            for (const [width, colour, strength] of [
                [5, GOLD, 0.22],
                [2, IVORY, 1],
            ]) {
                g.lineStyle(width, colour, alpha * strength);
                for (let step = 0; step < 7; step++) {
                    const a = start + ((end - start) * step) / 7 + (i % 2 ? 1 : -1) * t * 0.08;
                    const b = a + (end - start) / 7;
                    const lift = t * (i % 2 ? 5 : 1);
                    g.lineBetween(
                        Math.round(Math.cos(a) * rx),
                        Math.round(30 + Math.sin(a) * ry - lift),
                        Math.round(Math.cos(b) * rx),
                        Math.round(30 + Math.sin(b) * ry - lift)
                    );
                }
            }
        });
        // Detached shoulder-height pieces carry the protective shell outward.
        for (const side of [-1, 1]) {
            for (const [width, colour, strength] of [
                [5, GOLD, 0.25],
                [2, IVORY, 1],
            ]) {
                this.front.lineStyle(width, colour, alpha * strength);
                const x = side * (42 + t * 9),
                    y = -12 - t * 4;
                this.front.lineBetween(
                    Math.round(x - side * 6),
                    Math.round(y - 6),
                    Math.round(x),
                    Math.round(y - 3)
                );
                this.front.lineBetween(
                    Math.round(x),
                    Math.round(y - 3),
                    Math.round(x + side * 2),
                    Math.round(y + 3)
                );
            }
        }
    }

    private drawArmed(): void {
        if (this.stopped) return;
        const t = this.state.cast;
        // Establish the floor first, then resolve the runes and upper protection.
        const groundT = Math.min(1, t / 0.4);
        const groundAlpha = 0.15 + groundT * 0.85;
        const runeAlpha = Math.max(0, Math.min(1, (t - 0.2) / 0.35));
        const haloY = CAST_HALO_Y + Math.round((1 - t) * 6);
        const haloOpacity = Math.max(0, (t - 0.25) / 0.75);
        this.back.clear();
        this.front.clear();
        const groundScale = 0.8 + groundT * 0.2;
        for (const pixel of CAST_GROUND) {
            this.back.fillStyle(GOLD, pixel.alpha * groundAlpha);
            this.back.fillRect(
                Math.round(pixel.x * groundScale),
                30 + Math.round(pixel.y * groundScale),
                2,
                2
            );
        }
        // The protective dome ends at the ground plane; no second oval underfoot.
        this.back.lineStyle(1, GOLD, 0.3 * Math.max(0, Math.min(1, (t - 0.35) / 0.5)));
        for (let i = 0; i < 24; i++) {
            const start = Math.PI + (i * Math.PI) / 24,
                end = start + Math.PI / 24;
            this.back.lineBetween(
                Math.round(Math.cos(start) * 29),
                30 + Math.round(Math.sin(start) * 44),
                Math.round(Math.cos(end) * 29),
                30 + Math.round(Math.sin(end) * 44)
            );
        }
        const expansion = -8 * (1 - groundT);
        this.ring(this.front, 0.75 * groundAlpha, false, expansion);
        for (const [x, y, rear] of [
            [0, 20 - expansion * 0.25, 1],
            [0, 40 + expansion * 0.25, 0],
            [-32 - expansion, 30, 0],
            [32 + expansion, 30, 0],
        ]) {
            const px = Math.round(x),
                py = Math.round(y),
                layer = rear ? this.back : this.front;
            layer.lineStyle(3, GOLD, runeAlpha * 0.15);
            layer.lineBetween(px - 5, py, px + 5, py);
            layer.lineBetween(px, py - 5, px, py + 5);
            layer.lineStyle(1, IVORY, runeAlpha);
            CAST_RUNE_POINTS.forEach(([dx, dy], i) => {
                const [nx, ny] = CAST_RUNE_POINTS[(i + 1) % CAST_RUNE_POINTS.length];
                layer.lineBetween(px + dx, py + dy, px + nx, py + ny);
            });
            layer.fillStyle(GOLD, runeAlpha);
            layer.fillRect(px, py, 1, 1);
        }
        // Tiny sunrise over the health bars, separate from the hero's hat.
        this.front.lineStyle(2, GOLD, haloOpacity);
        for (let i = 0; i < CAST_HALO_RADIUS; i++) {
            const x = -CAST_HALO_RADIUS + i * 2,
                next = x + 2;
            this.front.lineBetween(
                x,
                Math.round(haloY - Math.sqrt(Math.max(0, CAST_HALO_RADIUS ** 2 - x * x))),
                next,
                Math.round(haloY - Math.sqrt(Math.max(0, CAST_HALO_RADIUS ** 2 - next * next)))
            );
        }
        for (let i = 0; i < 5; i++) {
            const a = Math.PI + (i * Math.PI) / 4;
            this.front.lineBetween(
                Math.round(Math.cos(a) * 13),
                Math.round(haloY + Math.sin(a) * 13),
                Math.round(Math.cos(a) * 17),
                Math.round(haloY + Math.sin(a) * 17)
            );
        }
        this.motes(this.front, Math.max(0, (t - 0.5) * 2) * 0.7, 0);
    }

    trigger(healPct = 0.3): void {
        if (this.stopped) return;
        this.label.setText(`+${Math.round(healPct * 100)}% HP`);
        // Reserve the status-bar clearance and pick one side for the complete flash
        // so camera movement cannot make
        // the cue jump between above/below the character mid-animation.
        this.labelBelow =
            this.player.y - 72 - this.label.height / 2 < this.scene.cameras.main.worldView.top + 8;
        this.tweens.forEach((tween) => tween.remove());
        this.tweens = [];
        this.state.burst = 0;
        this.tweens.push(
            this.scene.tweens.add({
                targets: this.state,
                burst: 1,
                duration: 800,
                onUpdate: () => this.drawBurst(),
                onComplete: () => this.cleanup(),
            })
        );
        this.drawBurst();
    }

    private drawBurst(): void {
        if (this.stopped) return;
        const t = this.state.burst;
        const opacity = t < 0.15 ? t / 0.15 : t < 0.45 ? 1 : (1 - t) / 0.55;
        const labelOpacity = t < 0.15 ? t / 0.15 : t < 0.7 ? 1 : (1 - t) / 0.3;
        const view = this.scene.cameras.main.worldView;
        const halfHeight = this.label.height / 2;
        const halfWidth = this.label.width / 2;
        const labelX = Math.max(
            view.left + halfWidth + 8,
            Math.min(view.right - halfWidth - 8, this.player.x)
        );
        const desiredY = this.player.y + (this.labelBelow ? 52 : -56) - t * 6;
        const labelY = Math.max(
            view.top + halfHeight + 8,
            Math.min(view.bottom - halfHeight - 8, desiredY)
        );
        this.label
            .setVisible(labelOpacity > 0)
            .setAlpha(labelOpacity)
            .setX(Math.round(labelX))
            .setY(Math.round(labelY));
        this.back.clear();
        // No horizontal clipping plane: the transparent lower arc wraps the torso.
        for (const pixel of SUN_PIXELS) {
            this.back.fillStyle(pixel.colour, opacity * pixel.alpha);
            this.back.fillRect(pixel.x, pixel.y, 2, 2);
        }
        this.front.clear().lineStyle(2, IVORY, opacity);
        // Three detached sunrise flares frame the healing cue; shorter rays
        // stay close to the sun instead of repeating one uniform spoke shape.
        const drift = t * 3;
        this.ray(-50 - drift, -58 - drift, -66 - drift, -82 - drift, 3, opacity);
        this.ray(0, -78 - drift, 0, -104 - drift, 3.5, opacity);
        this.ray(50 + drift, -58 - drift, 66 + drift, -82 - drift, 3, opacity);
        for (const [angle, length, width] of [
            [190, 8, 1.5],
            [215, 7, 1.5],
            [243, 6, 1],
            [270, 8, 1.5],
            [297, 6, 1],
            [325, 7, 1.5],
            [350, 8, 1.5],
        ]) {
            const a = (angle * Math.PI) / 180;
            this.ray(
                Math.cos(a) * 48,
                Math.sin(a) * 39,
                Math.cos(a) * (48 + length),
                Math.sin(a) * (39 + length),
                width,
                opacity
            );
        }
        // Carry the consumed halo into the first flash as separating pieces,
        // rather than erasing the armed silhouette in a single frame.
        const haloFade = Math.max(0, 1 - t / 0.25);
        this.front.lineStyle(2, GOLD, haloFade);
        for (let i = 0; i < 6; i++) {
            const angle = Math.PI + (i * Math.PI) / 5;
            const radius = CAST_HALO_RADIUS + t * 28;
            const end = angle + 0.16;
            this.front.lineBetween(
                Math.round(Math.cos(angle) * radius),
                Math.round(CAST_HALO_Y + Math.sin(angle) * radius),
                Math.round(Math.cos(end) * radius),
                Math.round(CAST_HALO_Y + Math.sin(end) * radius)
            );
        }
        this.ring(this.front, opacity, true, t * 12);
        this.burstMotes(opacity, t);
    }

    private ray(
        x: number,
        y: number,
        tipX: number,
        tipY: number,
        width: number,
        alpha: number
    ): void {
        const length = Math.hypot(tipX - x, tipY - y);
        const px = -(tipY - y) / length,
            py = (tipX - x) / length;
        const mx = (x + tipX) / 2,
            my = (y + tipY) / 2;
        for (const [colour, size] of [
            [GOLD, width],
            [IVORY, width * 0.35],
        ]) {
            this.front.fillStyle(colour, alpha);
            for (const [ax, ay] of [
                [x, y],
                [tipX, tipY],
            ]) {
                this.front.fillTriangle(
                    Math.round(ax),
                    Math.round(ay),
                    Math.round(mx + px * size),
                    Math.round(my + py * size),
                    Math.round(mx - px * size),
                    Math.round(my - py * size)
                );
            }
        }
    }

    private motes(g: GameObjects.Graphics, alpha: number, expansion: number): void {
        g.fillStyle(GOLD, alpha);
        for (let i = 0; i < 8; i++) {
            const a = (i * Math.PI) / 4;
            g.fillRect(
                Math.round(Math.cos(a) * (36 + expansion)),
                Math.round(5 + Math.sin(a) * (30 + expansion)),
                2,
                2
            );
        }
    }

    private burstMotes(alpha: number, t: number): void {
        const seeds = [
            [-49, 14, 2, -9, -9],
            [-44, 39, 1, -8, 5],
            [-21, 49, 2, -3, 5],
            [8, 52, 1, 0, 7],
            [36, 45, 2, 7, 6],
            [49, 21, 2, 10, -2],
            [54, -8, 1, 8, -6],
            [-54, -12, 1, -8, -6],
            [-29, -29, 1, -5, -8],
            [26, -34, 1, 5, -8],
            [-38, 9, 1, -5, 1],
            [31, 24, 1, 6, 2],
        ];
        seeds.forEach(([x, y, size, dx, dy], i) => {
            const fadeStart = 0.4 + (i % 3) * 0.12;
            const fade = t <= fadeStart ? 1 : (1 - t) / (1 - fadeStart);
            this.front.fillStyle(i % 4 ? GOLD : IVORY, alpha * fade * (0.65 + (i % 3) * 0.175));
            this.front.fillRect(Math.round(x + t * dx), Math.round(y + t * dy), size, size);
        });
    }

    cleanup(): void {
        if (this.stopped) return;
        this.stopped = true;
        this.tweens.forEach((tween) => tween.remove());
        this.tweens = [];
        this.back.destroy();
        this.front.destroy();
        this.label.destroy();
    }
}
