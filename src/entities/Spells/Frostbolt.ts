import { SPELL_VALUES } from "@/lib/spellValues";
import Spell from "./Spell";
import { spellDefDefaults } from "@/types/game";
import type { SpellOptions } from "@/types/game";
import type Enemy from "@entities/Enemy/Enemy";
import type { EffectValue } from "@entities/UI/StatusEffects";
import { applyCC } from "@entities/Enemy/applyCC";

// Index signature lets the concrete stat-modifier map satisfy the
// `Record<string, EffectValue>` that StatusEffects (Boons/Banes) consumes.
interface FrostboltValue {
    [key: string]: EffectValue;
    speed: (baseSpeed: number) => number;
}

class Frostbolt extends Spell {
    public readonly cc = "slow";
    public type: string;
    public duration: number;
    public value: FrostboltValue;
    public timer!: Phaser.Time.TimerEvent;

    constructor(config: SpellOptions) {
        const defaults = {
            name: "frostbolt",
            ...spellDefDefaults("Frostbolt"),
            type: "magic",
            duration: SPELL_VALUES.Frostbolt.duration,
            projectile: { key: "frostbolt-effect", frame: 0, speed: 400 },
            value: SPELL_VALUES.Frostbolt.modifiers,
        };

        super({ ...defaults, ...config });
        this.type = "magic";
        this.duration = SPELL_VALUES.Frostbolt.duration;
        this.value = SPELL_VALUES.Frostbolt.modifiers;
    }

    effect(target: Enemy): void {
        const value = this.setValue(SPELL_VALUES.Frostbolt.damage);
        target.health.adjustValue(-value.amount, this.type, value.crit);

        target.banes.addEffect(this);
        target.monster.setTint(0x9999ff);

        const timer_config = {
            delay: applyCC(target, this.duration) * 1000 + 1, // After the bane expires
            callback: this.clearEffect,
            callbackScope: this,
        };
        this.timer = this.scene.time.addEvent(timer_config);
    }

    clearEffect(): void {
        if (
            this.target &&
            typeof this.target === "object" &&
            "banes" in this.target &&
            "monster" in this.target
        ) {
            if (!(this.target as Enemy).banes.contains(this))
                (this.target as Enemy).monster.clearTint();
        }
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

export default Frostbolt;
