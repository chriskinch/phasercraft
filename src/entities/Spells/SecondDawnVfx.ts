import type { GameSceneLike } from "@/types/scene";
import { FONTS, pixelFontSize } from "@config/fonts";
import type { GameObjects, Scene, Tweens } from "phaser";
import type Player from "@entities/Player/Player";

const GOLD = 0xffd36b;
const IVORY = 0xfff5c8;

// Fixed pixel geometry and radial colour interpolation are prepared once.
// Only opacity changes during playback, retaining the approved bright core,
// 88px width and curved lower contour without rebuilding the mesh each frame.
const SUN_PIXELS = (() => {
    const pixels: { x: number; y: number; colour: number; alpha: number }[] = [];
    for (let y = -28; y <= 34; y += 2) {
        for (let x = -44; x <= 44; x += 2) {
            const d = Math.hypot(x / 44, (y - 3) / 30);
            if (d >= 1) continue;
            const mix = Math.max(0, Math.min(1, (d - 0.5) / 0.35));
            const green = Math.round(245 - 34 * mix);
            const blue = Math.round(200 - 93 * mix);
            pixels.push({
                x,
                y,
                colour: 0xff0000 | (green << 8) | blue,
                alpha: Math.min(1, (1 - d) / 0.28),
            });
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
            .bitmapText(0, -72, FONTS.outline, "", pixelFontSize(2))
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
        g.lineStyle(2, GOLD, alpha);
        const rx = 32 + expansion,
            ry = 10 + expansion * 0.25;
        const steps = broken ? 96 : 64;
        for (let i = 0; i < steps; i++) {
            if (broken && i % 16 > 8) continue;
            const a = (i / steps) * Math.PI * 2,
                b = ((i + 1) / steps) * Math.PI * 2;
            g.lineBetween(
                Math.round(Math.cos(a) * rx),
                30 + Math.round(Math.sin(a) * ry),
                Math.round(Math.cos(b) * rx),
                30 + Math.round(Math.sin(b) * ry)
            );
        }
    }

    private drawArmed(): void {
        if (this.stopped) return;
        const t = this.state.cast;
        const a = 0.15 + t * 0.85;
        const haloY = -43 + Math.round((1 - t) * 6);
        const haloOpacity = Math.max(0, (t - 0.25) / 0.75);
        this.back
            .clear()
            .lineStyle(1, GOLD, 0.3 * Math.max(0, (t - 0.2) / 0.8))
            .strokeEllipse(0, 5, 58, 65);
        this.front.clear();
        const expansion = -8 * (1 - t);
        this.ring(this.front, 0.75 * a, false, expansion);
        for (const [x, y] of [
            [0, 40 + expansion * 0.25],
            [-32 - expansion, 30],
            [32 + expansion, 30],
        ]) {
            const px = Math.round(x),
                py = Math.round(y);
            this.front.lineStyle(1, IVORY, a);
            this.front.lineBetween(px, py - 3, px + 3, py);
            this.front.lineBetween(px + 3, py, px, py + 3);
            this.front.lineBetween(px, py + 3, px - 3, py);
            this.front.lineBetween(px - 3, py, px, py - 3);
        }
        // Tiny sunrise over the health bars, separate from the hero's hat.
        this.front.lineStyle(2, GOLD, haloOpacity);
        for (let i = 0; i < 12; i++) {
            const x = -12 + i * 2,
                next = x + 2;
            this.front.lineBetween(
                x,
                Math.round(haloY - Math.sqrt(Math.max(0, 144 - x * x))),
                next,
                Math.round(haloY - Math.sqrt(Math.max(0, 144 - next * next)))
            );
        }
        for (let i = 0; i < 5; i++) {
            const a = Math.PI + (i * Math.PI) / 4;
            this.front.lineBetween(
                Math.round(Math.cos(a) * 17),
                Math.round(haloY + Math.sin(a) * 17),
                Math.round(Math.cos(a) * 22),
                Math.round(haloY + Math.sin(a) * 22)
            );
        }
        this.motes(this.front, Math.max(0, (t - 0.5) * 2) * 0.7, 0);
    }

    trigger(healPct = 0.3): void {
        if (this.stopped) return;
        this.label.setText(`+${Math.round(healPct * 100)}% HP`);
        // Pick one side for the complete flash so camera movement cannot make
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
        const desiredY = this.player.y + (this.labelBelow ? 52 : -72) - t * 6;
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
        for (let i = 0; i < 7; i++) {
            const angle =
                i === 1 ? Math.PI * 1.25 : i === 5 ? Math.PI * 1.75 : Math.PI + (i * Math.PI) / 6;
            const major = i === 1 || i === 3 || i === 5;
            const drift = t * 4;
            const x = Math.cos(angle) * (48 + drift);
            const y = 3 + Math.sin(angle) * (37 + drift);
            const tipX = Math.cos(angle) * (major ? 69 + drift : 58 + drift);
            const tipY = 3 + Math.sin(angle) * (major ? 58 + drift : 47 + drift);
            if (major) {
                this.front.fillStyle(IVORY, opacity);
                this.front.fillTriangle(
                    Math.round(x - Math.sin(angle) * 2),
                    Math.round(y + Math.cos(angle) * 2),
                    Math.round(x + Math.sin(angle) * 2),
                    Math.round(y - Math.cos(angle) * 2),
                    Math.round(tipX),
                    Math.round(tipY)
                );
            } else {
                this.front.lineBetween(
                    Math.round(x),
                    Math.round(y),
                    Math.round(tipX),
                    Math.round(tipY)
                );
            }
        }
        // Carry the consumed halo into the first flash as separating pieces,
        // rather than erasing the armed silhouette in a single frame.
        const haloFade = Math.max(0, 1 - t / 0.25);
        this.front.lineStyle(2, GOLD, haloFade);
        for (let i = 0; i < 6; i++) {
            const angle = Math.PI + (i * Math.PI) / 5;
            const radius = 12 + t * 28;
            const end = angle + 0.16;
            this.front.lineBetween(
                Math.round(Math.cos(angle) * radius),
                Math.round(-43 + Math.sin(angle) * radius),
                Math.round(Math.cos(end) * radius),
                Math.round(-43 + Math.sin(end) * radius)
            );
        }
        this.ring(this.front, opacity, true, t * 12);
        this.motes(this.front, opacity, t * 15, t);
    }

    private motes(g: GameObjects.Graphics, alpha: number, expansion: number, burst?: number): void {
        for (let i = 0; i < 8; i++) {
            const a = (i * Math.PI) / 4;
            const fadeStart = 0.45 + (i % 3) * 0.12;
            const fade =
                burst === undefined || burst <= fadeStart ? 1 : (1 - burst) / (1 - fadeStart);
            const rise = burst === undefined ? 0 : Math.round(burst * (i % 2 ? 8 : 5));
            g.fillStyle(GOLD, alpha * fade);
            g.fillRect(
                Math.round(Math.cos(a) * (36 + expansion)),
                Math.round(5 + Math.sin(a) * (30 + expansion)) - rise,
                2,
                2
            );
        }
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
