import { restartEffectTimer } from "@entities/UI/restartEffectTimer";
import { SPELL_VALUES } from "@/lib/spellValues";
import Boon from "./Boon";
import { spellDefDefaults } from "@/types/game";
import { scaleEffect } from "@/lib/levelScaling";
import type { SpellOptions } from "@/types/game";
import type { EffectValue } from "@entities/UI/StatusEffects";
import { playerBoonDuration } from "@helpers/playerEffectBonuses";
import { enrageKillExtension } from "@/lib/augments";
import { playerAugments } from "@helpers/playerAugments";
import { ENEMY_KILLED, type DeathContext } from "@entities/Enemy/death";

// Index signature lets the concrete stat-modifier map satisfy the
// `Record<string, EffectValue>` that StatusEffects (Boons/Banes) consumes.
interface EnrageValue {
    [key: string]: EffectValue;
    critical_chance: number;
    attack_power: (baseAttackPower: number) => number;
    health_regen_value: (baseRegenValue: number) => number;
    health_regen_rate: number;
}

class Enrage extends Boon {
    public type: string;
    public duration: number;
    public value: EnrageValue;
    public timer?: Phaser.Time.TimerEvent;
    // L1 values; applyLevel() derives duration/value from them.
    private baseDuration!: number;
    private baseValue!: EnrageValue;
    // Seconds Bloodlust has added to the current cast (capped); a recast or
    // refresh restarts at the full duration, so it resets.
    private extendedSec = 0;

    constructor(config: SpellOptions) {
        const defaults = {
            name: "enrage",
            ...spellDefDefaults("Enrage"),
            type: "physical",
            duration: SPELL_VALUES.Enrage.duration,
            value: SPELL_VALUES.Enrage.modifiers,
        };

        super({ ...defaults, ...config });

        this.hasAnimation = false;
        this.type = "physical";
        this.duration = SPELL_VALUES.Enrage.duration;
        this.value = SPELL_VALUES.Enrage.modifiers;
        this.baseDuration = this.duration;
        this.baseValue = this.value;
        this.applyLevel();
        this.scene.events.on(ENEMY_KILLED, this.onEnemyKilled, this);
    }

    applyLevel(): void {
        this.duration = playerBoonDuration(this.spellType, this.baseDuration, this.level);
        this.value = scaleEffect(this.spellType, this.baseValue, this.level);
    }

    refreshDuration(): void {
        restartEffectTimer(this.timer);
        this.extendedSec = 0;
    }

    // Bloodlust: the player's own kills while Enrage is up extend it. The
    // augment is read live, so a swap applies on the next kill.
    onEnemyKilled(context: DeathContext): void {
        if (context.killer !== "player") return;
        if (!this.player.boons.contains(this)) return;
        const sec = enrageKillExtension(playerAugments(), this.extendedSec);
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
        this.player.boons.addEffect(this);
        this.player.hero.setTint(0xff3333);

        const timer_config = {
            delay: this.duration * 1000 + 1, // Extra ms to ensure effect is over before clearing
            callback: this.clearEffect,
            callbackScope: this,
        };
        this.timer = this.scene.time.addEvent(timer_config);
    }

    clearEffect(): void {
        this.timer = undefined;
        if (!this.player.boons.contains(this)) this.player.hero.clearTint();
    }

    cleanup(): void {
        this.timer?.remove();
        this.timer = undefined;
        this.scene?.events.off(ENEMY_KILLED, this.onEnemyKilled, this);
        super.cleanup();
    }

    setAnimation(): void {}
    animationUpdate(): void {}
}

export default Enrage;
