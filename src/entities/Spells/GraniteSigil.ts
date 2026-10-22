import { SPELL_VALUES } from "@/lib/spellValues";
import { levelFactor, scaleEffect } from "@/lib/levelScaling";
import { spellDefDefaults } from "@/types/game";
import type { SpellOptions } from "@/types/game";
import Boon from "./Boon";

// Defence uses the existing Boons stat path. The slow has a separate source
// identity and clock: cleansing it never removes or re-applies the defence.
class GraniteSigil extends Boon {
    public duration: number;
    public value: { defence: number };
    private cast?: object;
    private expiry?: Phaser.Time.TimerEvent;
    private rune?: Phaser.GameObjects.Graphics;
    private runeTween?: Phaser.Tweens.Tween;
    private activeSigil = false;

    constructor(config: SpellOptions) {
        super({ name: "granitesigil", ...spellDefDefaults("GraniteSigil"), ...config });
        this.hasAnimation = false;
        this.duration = SPELL_VALUES.GraniteSigil.duration;
        this.value = SPELL_VALUES.GraniteSigil.modifiers;
        this.applyLevel();
    }

    applyLevel(): void {
        this.duration =
            SPELL_VALUES.GraniteSigil.duration *
            levelFactor(this.spellType, "duration", this.level);
        this.value = scaleEffect(this.spellType, SPELL_VALUES.GraniteSigil.modifiers, this.level);
    }

    effect(): void {
        this.expiry?.remove();
        const cast = {};
        this.cast = cast;
        this.activeSigil = true;
        // Both managers refresh this source on a recast rather than stacking it.
        this.player.boons.addEffect(this);
        this.player.banes.applyOwnedSlow(this, {
            durationMs: this.duration * 1000,
            speed: (speed) => -speed * SPELL_VALUES.GraniteSigil.slow,
        });
        this.expiry = this.scene.time.addEvent({
            delay: this.duration * 1000,
            callback: () => {
                if (this.cast === cast) this.endSigil();
            },
        });
        this.scene.events.off("player:dead", this.endSigil, this);
        this.scene.events.once("player:dead", this.endSigil, this);
        this.showRune();
    }

    private showRune(): void {
        this.clearRune();
        const { x, y } = this.player.centre();
        const rune = this.scene.add.graphics({ x, y }).setDepth(1001);
        rune.lineStyle(2, 0xc5baa2, 1);
        rune.strokeCircle(0, 0, 16);
        rune.lineBetween(0, -12, 10, 0);
        rune.lineBetween(10, 0, 0, 12);
        rune.lineBetween(0, 12, -10, 0);
        rune.lineBetween(-10, 0, 0, -12);
        rune.lineBetween(-5, 0, 5, 0);
        this.rune = rune;
        this.runeTween = this.scene.tweens.add({
            targets: rune,
            scale: 1.5,
            alpha: 0,
            duration: 450,
            onComplete: () => {
                if (this.rune !== rune) return;
                this.runeTween = undefined;
                this.rune = undefined;
                rune.destroy();
            },
        });
    }

    private clearRune(): void {
        this.runeTween?.stop();
        this.runeTween = undefined;
        this.rune?.destroy();
        this.rune = undefined;
    }

    endSigil(): void {
        this.cast = undefined;
        this.expiry?.remove();
        this.expiry = undefined;
        this.scene?.events.off("player:dead", this.endSigil, this);
        this.clearRune();
        if (!this.activeSigil) return;
        this.activeSigil = false;
        this.player.banes.removeOwnedSlow(this);
        // StatusEffects owns the boon expiry timer; release only our entry on
        // removal/death. Other boons and their clocks must remain untouched.
        this.player.boons.timers[this.name]?.remove();
        delete this.player.boons.timers[this.name];
        if (this.player.boons.contains(this)) this.player.boons.removeEffect(this);
    }

    cleanup(): void {
        this.endSigil();
        super.cleanup();
    }

    setAnimation(): void {}
    animationUpdate(): void {}
}

export default GraniteSigil;
