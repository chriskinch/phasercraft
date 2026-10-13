import { SPELL_VALUES } from "@/lib/spellValues";
import Spell from "./Spell";
import { spellDefDefaults } from "@/types/game";
import type { SpellOptions } from "@/types/game";
import type Player from "@entities/Player/Player";

class Faith extends Spell {
    public frequency: number;
    public duration: number;
    public type: string;
    public timer!: Phaser.Time.TimerEvent;

    constructor(config: SpellOptions) {
        const defaults = {
            name: "faith",
            ...spellDefDefaults("Faith"),
            frequency: SPELL_VALUES.Faith.interval,
            duration: SPELL_VALUES.Faith.duration,
            type: "heal",
        };

        super({ ...defaults, ...config });

        this.frequency = SPELL_VALUES.Faith.interval;
        this.duration = SPELL_VALUES.Faith.duration;
        this.type = "heal";

        this.scene.events.once("player:dead", this.clearEffect, this);
    }

    effect(target: Player): void {
        const timer_config = {
            delay: this.frequency * 1000,
            repeat: Math.round(this.duration / this.frequency) - 1,
            callback: this.overTimeEffect,
            args: [target],
            callbackScope: this,
        };
        this.timer = this.scene.time.addEvent(timer_config);
        const value = this.setValue(SPELL_VALUES.Faith.healing);
        target.health.adjustValue(value.amount, this.type, false);
    }

    overTimeEffect(target: Player): void {
        const value = this.setValue(SPELL_VALUES.Faith.healing);
        target.health.adjustValue(value.amount, this.type, value.crit);
    }

    clearEffect(): void {
        if (this.timer) this.timer.remove();
    }

    animationUpdate(): void {
        if (
            this.target &&
            typeof this.target === "object" &&
            "x" in this.target &&
            "y" in this.target
        ) {
            this.x = this.target.x as number;
            this.y = this.target.y as number;
        }
    }
}

export default Faith;
