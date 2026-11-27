import { SPELL_VALUES } from "@/lib/spellValues";
import Spell from "./Spell";
import { spellDefDefaults } from "@/types/game";
import type { SpellOptions } from "@/types/game";
import type Enemy from "@entities/Enemy/Enemy";
import type { EffectValue } from "@entities/UI/StatusEffects";
import { applyCC } from "@entities/Enemy/applyCC";
import { spellSource } from "@entities/Enemy/events";
import { playerEffectDuration } from "@helpers/playerEffectBonuses";

// Index signature lets the concrete stat-modifier map satisfy the
// `Record<string, EffectValue>` that an effect's stats take.
interface FrostboltValue {
    [key: string]: EffectValue;
    speed: (baseSpeed: number) => number;
}

export const FROSTBOLT_TINT = 0x9999ff;

class Frostbolt extends Spell {
    public type: string;
    public duration: number;
    public value: FrostboltValue;
    public timer!: Phaser.Time.TimerEvent;
    private slowTintTimers = new Map<Enemy, Set<Phaser.Time.TimerEvent>>();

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
        this.applyLevel();
    }

    applyLevel(): void {
        this.duration = playerEffectDuration(
            this.spellType,
            SPELL_VALUES.Frostbolt.duration,
            this.level
        );
    }

    effect(target: Enemy): void {
        const value = this.setValue(SPELL_VALUES.Frostbolt.damage);
        target.hit({
            power: value.amount,
            type: this.type,
            crit: value.crit,
            source: spellSource(this.spellType),
        });

        target.effects.apply({
            id: "frostbolt",
            source: this,
            durationMs: this.duration * 1000,
            stats: this.value,
            onConsumed: () => this.onSlowConsumed(target),
        });
        target.monster.setTint(FROSTBOLT_TINT);

        const timers = this.slowTintTimers.get(target) ?? new Set<Phaser.Time.TimerEvent>();
        const timer = this.scene.time.addEvent({
            delay: applyCC(target, this.duration) * 1000 + 1, // After the bane expires
            callback: () => {
                timers.delete(timer);
                if (!timers.size) this.slowTintTimers.delete(target);
                this.clearEffect();
            },
        });
        timers.add(timer);
        this.slowTintTimers.set(target, timers);
        this.timer = timer;
    }

    onSlowConsumed(target: Enemy): void {
        const timers = this.slowTintTimers.get(target);
        if (!timers) return;
        timers.forEach((timer) => timer.remove());
        this.slowTintTimers.delete(target);
        if (!target.alive) return;
        const sprite = target.monster;
        // Another effect may have replaced the tint since this slow landed.
        if (
            sprite.tintTopLeft === FROSTBOLT_TINT &&
            sprite.tintTopRight === FROSTBOLT_TINT &&
            sprite.tintBottomLeft === FROSTBOLT_TINT &&
            sprite.tintBottomRight === FROSTBOLT_TINT
        )
            sprite.clearTint();
    }

    cleanup(): void {
        this.slowTintTimers.forEach((timers) => timers.forEach((timer) => timer.remove()));
        this.slowTintTimers.clear();
        super.cleanup();
    }

    clearEffect(): void {
        if (
            this.target &&
            typeof this.target === "object" &&
            "effects" in this.target &&
            "monster" in this.target
        ) {
            if (!(this.target as Enemy).effects.has("frostbolt"))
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
