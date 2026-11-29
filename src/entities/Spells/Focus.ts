import { restartEffectTimer } from "@entities/UI/restartEffectTimer";
import { SPELL_VALUES } from "@/lib/spellValues";
import Boon from "./Boon";
import { spellDefDefaults } from "@/types/game";
import { scaleEffect } from "@/lib/levelScaling";
import type { SpellOptions } from "@/types/game";
import type { EffectValue, StatusEffect } from "@entities/UI/StatusEffects";
import { playerBoonDuration } from "@helpers/playerEffectBonuses";
import { focusAfterimage, focusCritExtension } from "@/lib/augments";
import { playerAugments } from "@helpers/playerAugments";
import { PLAYER_DAMAGE_DEALT } from "@entities/Enemy/events";
import type { PlayerDamageEvent } from "@entities/Enemy/events";

// `attack_speed` is an interval in seconds (Player.attack uses
// `delay: attack_speed * 1000`), so a negative modifier means faster attacks.
interface FocusValue {
    [key: string]: EffectValue;
    critical_chance: number;
    attack_speed: (baseAttackSpeed: number) => number;
}

const FOCUS_VALUE: FocusValue = SPELL_VALUES.Focus.modifiers;

class Focus extends Boon {
    public type: string;
    public duration: number;
    public value: FocusValue;
    public timer?: Phaser.Time.TimerEvent;
    // L1 duration; applyLevel() derives duration/value (from FOCUS_VALUE).
    private baseDuration!: number;
    // Seconds Tunnel Vision has added to the current cast (capped); a recast or
    // refresh restarts at the full duration, so it resets.
    private extendedSec = 0;
    // Afterimage: the lingering share of the bonus after Focus ends (its own
    // boon, so the Effects engine expires it and the stats follow).
    private afterimage?: StatusEffect;

    constructor(config: SpellOptions) {
        const defaults = {
            name: "focus",
            ...spellDefDefaults("Focus"),
            type: "physical",
            duration: SPELL_VALUES.Focus.duration,
            value: FOCUS_VALUE,
        };

        super({ ...defaults, ...config });

        this.hasAnimation = false;
        this.type = "physical";
        this.duration = SPELL_VALUES.Focus.duration;
        this.value = FOCUS_VALUE;
        this.baseDuration = this.duration;
        this.applyLevel();
        this.scene.events.on(PLAYER_DAMAGE_DEALT, this.onDamageDealt, this);
    }

    applyLevel(): void {
        this.duration = playerBoonDuration(this.spellType, this.baseDuration, this.level);
        this.value = scaleEffect(this.spellType, FOCUS_VALUE, this.level);
    }

    refreshDuration(): void {
        restartEffectTimer(this.timer);
        this.extendedSec = 0;
    }

    // Tunnel Vision: the player's own crits (weapon or spell) while Focus is up
    // extend it. The augment is read live, so a swap applies on the next crit.
    onDamageDealt(event: PlayerDamageEvent): void {
        const { crit, source } = event;
        if (!crit || (source.kind !== "weapon" && source.kind !== "spell")) return;
        if (!this.player.boons.contains(this)) return;
        const sec = focusCritExtension(playerAugments(), this.extendedSec);
        if (sec <= 0) return;
        this.extendedSec += sec;
        this.player.boons.extendEffect(this, sec * 1000);
        if (this.timer) {
            const remaining = Math.max(0, this.timer.getRemaining());
            this.timer.remove(false);
            this.timer = this.scene.time.delayedCall(
                remaining + sec * 1000,
                this.clearEffect,
                [],
                this
            );
        }
    }

    effect(): void {
        this.extendedSec = 0;
        this.endAfterimage();
        this.player.boons.addEffect(this);
        this.player.hero.setTint(0x66ff99);

        this.timer?.remove();
        this.timer = this.scene.time.addEvent({
            delay: this.duration * 1000 + 1, // Extra ms to ensure effect is over before clearing
            callback: this.clearEffect,
            callbackScope: this,
        });
    }

    clearEffect(): void {
        this.timer = undefined;
        if (this.player.boons.contains(this)) return;
        this.player.hero.clearTint();
        this.startAfterimage();
    }

    // Afterimage: when Focus ends, keep a share of its bonus for a while. Read
    // live, so a swap applies on the next end. A recast replaces it.
    private startAfterimage(): void {
        const kept = focusAfterimage(playerAugments());
        if (!kept) return;
        this.endAfterimage();
        const value = Object.fromEntries(
            Object.entries(this.value).map(([key, v]) => [
                key,
                typeof v === "function" ? (base: number) => v(base) * kept.share : v * kept.share,
            ])
        );
        const afterimage = {
            name: "afterimage",
            duration: kept.durationSec,
            value,
            icon_name: this.icon_name,
        } as unknown as StatusEffect;
        this.afterimage = afterimage;
        this.player.boons.addEffect(afterimage);
    }

    private endAfterimage(): void {
        if (!this.afterimage) return;
        this.player.boons.removeEffect(this.afterimage);
        this.afterimage = undefined;
    }

    cleanup(): void {
        this.timer?.remove();
        this.timer = undefined;
        this.endAfterimage();
        this.scene?.events.off(PLAYER_DAMAGE_DEALT, this.onDamageDealt, this);
        super.cleanup();
    }

    setAnimation(): void {}
    animationUpdate(): void {}
}

export default Focus;
