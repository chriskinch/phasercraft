import { SPELL_VALUES } from "@/lib/spellValues";
import { levelFactor } from "@/lib/levelScaling";
import { spellDefDefaults, type SpellOptions } from "@/types/game";
import Spell from "./Spell";

/** Instant self-cast: restore a snapshot and remove only recent bane applications. */
export default class Rewind extends Spell {
    public window = SPELL_VALUES.Rewind.window;
    private flashes: Phaser.GameObjects.Graphics[] = [];
    private flashTweens: Phaser.Tweens.Tween[] = [];

    constructor(config: SpellOptions) {
        super({ name: "rewind", ...spellDefDefaults("Rewind"), ...config });
        this.hasAnimation = false;
        this.applyLevel();
    }

    applyLevel(): void {
        this.window =
            SPELL_VALUES.Rewind.window * levelFactor(this.spellType, "window", this.level);
    }

    effect(): void {
        const player = this.player;
        if (!player.alive) return;
        const msAgo = this.window * 1000;
        const sample = player.history?.sampleAt(msAgo);
        if (!sample) return;
        const departure = { x: player.x, y: player.y };
        player.banes.removeAppliedSince(this.scene.time.now - msAgo);
        // This is a state restore, so healing bonuses and critical chance cannot
        // change the recorded value. Resource.setValue clamps to current max HP.
        player.health.setValue(Math.max(player.health.getValue(), sample.health));
        player.restorePosition(sample);
        this.flash(departure.x, departure.y);
        this.flash(player.x, player.y);
    }

    private flash(x: number, y: number): void {
        const graphic = this.scene.add.graphics({ x, y: y + 12 }).setDepth(990);
        graphic.lineStyle(3, 0xa9eaff, 1).strokeCircle(0, 0, 22);
        graphic.lineStyle(2, 0xbb88ff, 0.8).strokeCircle(0, 0, 14);
        graphic.setScale(1, 0.5);
        this.flashes.push(graphic);
        const tween = this.scene.tweens.add({
            targets: graphic,
            scaleX: 1.5,
            scaleY: 0.75,
            alpha: 0,
            duration: 350,
            onComplete: () => {
                graphic.destroy();
                this.flashes = this.flashes.filter((entry) => entry !== graphic);
                this.flashTweens = this.flashTweens.filter((entry) => entry !== tween);
            },
        });
        this.flashTweens.push(tween);
    }

    setAnimation(): void {}
    startAnimation(): void {}
    animationUpdate(): void {}

    cleanup(): void {
        this.flashTweens.forEach((tween) => tween.remove());
        this.flashTweens = [];
        this.flashes.forEach((graphic) => graphic.destroy());
        this.flashes = [];
        super.cleanup();
    }
}
