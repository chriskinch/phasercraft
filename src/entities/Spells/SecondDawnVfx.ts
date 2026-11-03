import { FONTS, pixelFontSize } from "@config/fonts";
import type { GameObjects, Scene, Tweens } from "phaser";
import type Player from "@entities/Player/Player";

const GOLD = 0xffd36b;
const IVORY = 0xfff5c8;

// Owned by SecondDawn, which propagates destroy/shutdown/death cleanup.
// Both layers move with the player. The sun sits behind the unchanged hero.
export default class SecondDawnVfx {
    private back: GameObjects.Graphics;
    private front: GameObjects.Graphics;
    private label: GameObjects.BitmapText;
    private tweens: Tweens.Tween[] = [];
    private stopped = false;
    private state = { cast: 0, burst: 0 };

    constructor(
        private scene: Scene,
        player: Player
    ) {
        this.back = scene.add.graphics();
        this.front = scene.add.graphics();
        player.addAt(this.back, 0);
        player.add(this.front);
        this.label = scene.add
            .bitmapText(0, -72, FONTS.outline, "", pixelFontSize(2))
            .setOrigin(0.5)
            .setTint(0x8fef70)
            .setVisible(false);
        player.add(this.label);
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
        for (let i = 0; i < 64; i++) {
            if (broken && i % 16 > 9) continue;
            const a = (i / 64) * Math.PI * 2,
                b = ((i + 1) / 64) * Math.PI * 2;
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
        const a = 0.4 + this.state.cast * 0.6;
        this.back
            .clear()
            .lineStyle(1, GOLD, 0.3 * a)
            .strokeEllipse(0, 5, 58, 65);
        this.front.clear();
        this.ring(this.front, 0.75 * a);
        for (const [x, y] of [
            [0, 40],
            [-32, 30],
            [32, 30],
        ]) {
            this.front.lineStyle(1, IVORY, a);
            this.front.lineBetween(x, y - 3, x + 3, y);
            this.front.lineBetween(x + 3, y, x, y + 3);
            this.front.lineBetween(x, y + 3, x - 3, y);
            this.front.lineBetween(x - 3, y, x, y - 3);
        }
        // Tiny sunrise over the health bars, separate from the hero's hat.
        this.front.lineStyle(2, GOLD, a);
        for (let i = 0; i < 12; i++) {
            const x = -12 + i * 2,
                next = x + 2;
            this.front.lineBetween(
                x,
                -43 - Math.sqrt(Math.max(0, 144 - x * x)),
                next,
                -43 - Math.sqrt(Math.max(0, 144 - next * next))
            );
        }
        for (let i = 0; i < 5; i++) {
            const a = Math.PI + (i * Math.PI) / 4;
            this.front.lineBetween(
                Math.cos(a) * 17,
                -43 + Math.sin(a) * 17,
                Math.cos(a) * 22,
                -43 + Math.sin(a) * 22
            );
        }
        this.motes(this.front, a * 0.7, 0);
    }

    trigger(healPct = 0.3): void {
        if (this.stopped) return;
        this.label.setText(`+${Math.round(healPct * 100)}% HP`);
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
        this.label
            .setVisible(opacity > 0)
            .setAlpha(opacity)
            .setY(-72 - t * 6);
        this.back.clear();
        // Quantised radial falloff: the full lower ellipse curves inward and
        // fades behind the torso. No horizontal clipping plane or tail.
        for (let y = -28; y <= 34; y += 2) {
            for (let x = -44; x <= 44; x += 2) {
                const d = Math.hypot(x / 44, (y - 3) / 30);
                if (d >= 1) continue;
                const fade = Math.min(1, (1 - d) / 0.28);
                this.back.fillStyle(d < 0.65 ? IVORY : GOLD, opacity * fade);
                this.back.fillRect(x, y, 2, 2);
            }
        }
        this.front.clear().lineStyle(2, IVORY, opacity);
        for (let i = 0; i < 7; i++) {
            const a = Math.PI + (i * Math.PI) / 6;
            this.front.lineBetween(
                Math.cos(a) * 48,
                3 + Math.sin(a) * 37,
                Math.cos(a) * (58 + (i % 2 ? 0 : 6)),
                3 + Math.sin(a) * 50
            );
        }
        this.ring(this.front, opacity, true, t * 12);
        this.motes(this.front, opacity, t * 15);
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
