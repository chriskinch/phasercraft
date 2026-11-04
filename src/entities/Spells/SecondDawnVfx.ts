import { SECOND_DAWN_FRAME_SIZE } from "@config/secondDawnVfx";
import type { GameSceneLike } from "@/types/scene";
import { FONTS, pixelFontSize } from "@config/fonts";
import type { GameObjects, Scene, Tweens } from "phaser";
import type Player from "@entities/Player/Player";

const CAST_FRAMES = 5;

// Owned by SecondDawn; cleanup is propagated on expiry, death and scene shutdown.
// Fixed anchors keep the separate rear/front sheets aligned with the live hero.
export default class SecondDawnVfx {
    private back: GameObjects.Image;
    private front: GameObjects.Image;
    private label: GameObjects.BitmapText;
    private tweens: Tweens.Tween[] = [];
    private stopped = false;
    private labelBelow = false;
    private frame = -1;
    private state = { cast: 0, burst: 0 };

    constructor(
        private scene: Scene,
        private player: Player
    ) {
        this.back = scene.add
            .image(0, 10, "second-dawn-back", 0)
            .setOrigin(0.5, 136 / SECOND_DAWN_FRAME_SIZE);
        this.front = scene.add
            .image(0, 10, "second-dawn-front", 0)
            .setOrigin(0.5, 136 / SECOND_DAWN_FRAME_SIZE);
        player.addAt(this.back, 0);
        player.add(this.front);
        this.label = scene.add
            .bitmapText(0, -56, FONTS.outline, "", pixelFontSize(1))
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

    private showFrame(frame: number): void {
        if (frame === this.frame) return;
        this.frame = frame;
        this.back.setFrame(frame);
        this.front.setFrame(frame);
    }

    private drawArmed(): void {
        if (this.stopped) return;
        this.showFrame(Math.min(CAST_FRAMES - 1, Math.floor(this.state.cast * CAST_FRAMES)));
    }

    trigger(healPct = 0.3): void {
        if (this.stopped) return;
        this.label.setText(`+${Math.round(healPct * 100)}% HP`);
        // Hold the selected side for the full animation, preserving status-bar clearance.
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
        // Five authored trigger poses: ignition, peak, dispersal, remnants, clear.
        const phase = t < 0.15 ? 0 : t < 0.375 ? 1 : t < 0.625 ? 2 : t < 0.875 ? 3 : 4;
        this.showFrame(CAST_FRAMES + phase);
        const labelOpacity = phase === 0 || phase === 4 ? 0 : phase === 3 ? (0.875 - t) / 0.25 : 1;
        const view = this.scene.cameras.main.worldView;
        const halfHeight = this.label.height / 2;
        const halfWidth = this.label.width / 2;
        const labelX = Math.max(
            view.left + halfWidth + 8,
            Math.min(view.right - halfWidth - 8, this.player.x)
        );
        const desiredY = this.player.y + (this.labelBelow ? 52 : -48) - t * 6;
        const labelY = Math.max(
            view.top + halfHeight + 8,
            Math.min(view.bottom - halfHeight - 8, desiredY)
        );
        this.label
            .setVisible(labelOpacity > 0)
            .setAlpha(labelOpacity)
            .setX(Math.round(labelX))
            .setY(Math.round(labelY));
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
