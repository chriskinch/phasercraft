import { restartEffectTimer } from "@entities/UI/restartEffectTimer";
import { SPELL_VALUES } from "@/lib/spellValues";
import Boon from "./Boon";
import { spellDefDefaults } from "@/types/game";
import { scaleEffect } from "@/lib/levelScaling";
import type { SpellOptions } from "@/types/game";
import type { EffectValue } from "@entities/UI/StatusEffects";
import { playerEffectDuration } from "@helpers/playerEffectBonuses";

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
    public timer!: Phaser.Time.TimerEvent;
    // L1 values; applyLevel() derives duration/value from them.
    private baseDuration!: number;
    private baseValue!: EnrageValue;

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
    }

    applyLevel(): void {
        this.duration = playerEffectDuration(this.spellType, this.baseDuration, this.level);
        this.value = scaleEffect(this.spellType, this.baseValue, this.level);
    }

    refreshDuration(): void {
        restartEffectTimer(this.timer);
    }

    effect(): void {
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
        if (!this.player.boons.contains(this)) this.player.hero.clearTint();
    }

    cleanup(): void {
        this.timer?.remove();
        super.cleanup();
    }

    setAnimation(): void {}
    animationUpdate(): void {}
}

export default Enrage;
