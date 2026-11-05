import { SPELL_VALUES } from "@/lib/spellValues";
import { levelFactor } from "@/lib/levelScaling";
import { spellDefDefaults, type SpellOptions } from "@/types/game";
import store from "@store";
import type { EffectValue } from "@entities/UI/StatusEffects";
import Spell from "./Spell";
import { restartEffectTimer } from "@entities/UI/restartEffectTimer";

const BUFF_TINT = 0xff7777; // Lighter than Enrage's 0xff3333.

/** Instant self-cast: restore a snapshot and cleanse all player banes. */
export default class Rewind extends Spell {
    public window = SPELL_VALUES.Rewind.window;
    public maxHealthBonus = 0;
    public duration = SPELL_VALUES.Rewind.duration;
    public value: Record<string, EffectValue> = {};
    private buffTimer?: Phaser.Time.TimerEvent;
    private tintTimer?: Phaser.Time.TimerEvent;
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
        this.maxHealthBonus =
            SPELL_VALUES.Rewind.maxHealthBonus *
            levelFactor(this.spellType, "maxHealthBonus", this.level);
        // Read unbuffed power when Boons recalculates: recasts and other stat
        // effects cannot feed this bonus back into itself.
        const factor =
            SPELL_VALUES.Rewind.damageBuff * levelFactor(this.spellType, "damageBuff", this.level);
        const bonus = () => {
            const base = store.getState().game.base_stats;
            return ((base.attack_power ?? 0) + (base.magic_power ?? 0)) * factor;
        };
        this.value = { attack_power: bonus, magic_power: bonus };
    }

    refreshDuration(): void {
        restartEffectTimer(this.tintTimer);
    }

    effect(): void {
        const player = this.player;
        if (!player.alive) return;
        const msAgo = this.window * 1000;
        const sample = player.history?.sampleAt(msAgo);
        if (!sample) return;
        const departure = { x: player.x, y: player.y };
        player.banes.clearAll();
        // This is a state restore, so healing bonuses and critical chance cannot
        // change the recorded value. Resource.setValue clamps to current max HP.
        player.health.setValue(
            Math.max(
                player.health.getValue(),
                sample.health + player.health.stats.max * this.maxHealthBonus
            )
        );
        player.restorePosition(sample);
        player.boons.addEffect(this);
        this.buffTimer = player.boons.timers[this.name];
        this.tintTimer?.remove();
        player.hero.setTint(BUFF_TINT);
        this.tintTimer = this.scene.time.addEvent({
            delay: this.duration * 1000 + 1,
            callback: () => {
                if (!player.boons.contains(this)) this.clearBuffTint();
            },
        });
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

    private clearBuffTint(): void {
        const hero = this.player.hero;
        // A later effect may own the sprite's tint by the time this buff ends.
        if (
            [hero.tintTopLeft, hero.tintTopRight, hero.tintBottomLeft, hero.tintBottomRight].every(
                (tint) => tint === BUFF_TINT
            )
        )
            hero.clearTint();
    }

    cleanup(): void {
        this.tintTimer?.remove();
        this.tintTimer = undefined;
        this.clearBuffTint();
        this.buffTimer?.remove();
        if (this.buffTimer && this.player.boons.timers[this.name] === this.buffTimer)
            delete this.player.boons.timers[this.name];
        this.buffTimer = undefined;
        if (this.player.boons.contains(this)) this.player.boons.removeEffect(this);

        this.flashTweens.forEach((tween) => tween.remove());
        this.flashTweens = [];
        this.flashes.forEach((graphic) => graphic.destroy());
        this.flashes = [];
        super.cleanup();
    }
}
