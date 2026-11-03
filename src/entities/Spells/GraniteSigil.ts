import { restartEffectTimer } from "@entities/UI/restartEffectTimer";
import { SPELL_VALUES } from "@/lib/spellValues";
import { levelFactor, scaleEffect } from "@/lib/levelScaling";
import { spellDefDefaults } from "@/types/game";
import type { SpellOptions } from "@/types/game";
import type { StatusEffect } from "@entities/UI/StatusEffects";
import Boon from "./Boon";

// Defence uses the existing Boons stat path. The slow has a separate source
// identity and clock: cleansing it never removes or re-applies the defence.
class GraniteSigil extends Boon {
    public readonly shieldGainMultiplier = SPELL_VALUES.GraniteSigil.shieldGainMultiplier;
    public duration: number;
    public value: { defence: number };
    private cast?: object;
    private expiry?: Phaser.Time.TimerEvent;
    private rune?: Phaser.GameObjects.Graphics;
    private activeSigil = false;
    private listening = false;
    private startingDefenceBonus = 0;
    private accumulatedDefence = 0;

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
        const baseValue = scaleEffect(
            this.spellType,
            SPELL_VALUES.GraniteSigil.modifiers,
            this.level
        );
        this.value = { ...baseValue, defence: baseValue.defence + this.accumulatedDefence };
    }

    refreshDuration(): void {
        restartEffectTimer(this.expiry);
    }

    effect(): void {
        this.expiry?.remove();
        const cast = {};
        this.cast = cast;
        this.activeSigil = true;
        this.accumulatedDefence = 0;
        this.applyLevel();
        this.startingDefenceBonus = this.value.defence;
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
        if (!this.listening) {
            this.scene.events.on("player:damaged", this.onDamaged, this);
            this.listening = true;
        }
        this.scene.events.off("player:dead", this.endSigil, this);
        this.scene.events.once("player:dead", this.endSigil, this);
        this.showRune();
    }

    private showRune(): void {
        this.clearRune();
        const { x, y } = this.player.centre();
        const rune = this.scene.add
            .graphics({ x: x - this.player.x, y: y - this.player.y })
            .setDepth(1001);
        rune.lineStyle(2, 0xc5baa2, 1);
        rune.strokeCircle(0, 0, 16);
        rune.lineBetween(0, -12, 10, 0);
        rune.lineBetween(10, 0, 0, 12);
        rune.lineBetween(0, 12, -10, 0);
        rune.lineBetween(-10, 0, 0, -12);
        rune.lineBetween(-5, 0, 5, 0);
        this.player.add(rune);
        this.rune = rune;
    }

    private clearRune(): void {
        this.rune?.destroy();
        this.rune = undefined;
    }

    private onDamaged(): void {
        if (!this.activeSigil) return;
        const increase = this.startingDefenceBonus / 100;
        this.accumulatedDefence += increase;
        this.value = { ...this.value, defence: this.value.defence + increase };
        this.player.boons.calculate(this.player.boons.getChildren() as StatusEffect[]);
    }

    endSigil(): void {
        this.cast = undefined;
        this.expiry?.remove();
        this.expiry = undefined;
        if (this.listening) {
            this.scene?.events.off("player:damaged", this.onDamaged, this);
            this.listening = false;
        }
        this.scene?.events.off("player:dead", this.endSigil, this);
        this.clearRune();
        this.accumulatedDefence = 0;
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
