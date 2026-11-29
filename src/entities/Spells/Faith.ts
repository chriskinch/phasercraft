import { SPELL_VALUES } from "@/lib/spellValues";
import Spell from "./Spell";
import { healFromSpell } from "./spellHealAugments";
import { spellDefDefaults } from "@/types/game";
import type { SpellOptions } from "@/types/game";
import type Player from "@entities/Player/Player";
import { playerEffectDuration } from "@helpers/playerEffectBonuses";

class Faith extends Spell {
    private hotCasts?: Map<Phaser.Time.TimerEvent, () => void>;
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
        this.applyLevel();

        this.scene.events.once("player:dead", this.clearEffect, this);
    }

    // A HoT: the effect-duration bonus keeps whole ticks (`durationTick`).
    applyLevel(): void {
        this.duration = playerEffectDuration(
            this.spellType,
            SPELL_VALUES.Faith.duration,
            this.level,
            SPELL_VALUES.Faith.durationTick
        );
    }

    effect(target: Player): void {
        const casts = (this.hotCasts ??= new Map());
        let timer: Phaser.Time.TimerEvent;
        let release = () => {};
        const start = () => {
            if (timer) {
                timer.remove();
                casts.delete(timer);
            }
            let remaining = Math.round(this.duration / this.frequency);
            timer = this.scene.time.addEvent({
                delay: this.frequency * 1000,
                repeat: remaining - 1,
                callback: () => {
                    this.overTimeEffect(target);
                    if (--remaining === 0) {
                        release();
                        casts.delete(timer);
                    }
                },
            });
            this.timer = timer;
            casts.set(timer, () => release());
        };
        start();
        release = target.boons.registerHot(start);
        const value = this.setValue(SPELL_VALUES.Faith.healing);
        healFromSpell(this, target, value.amount, false, this.type);
    }

    overTimeEffect(target: Player): void {
        const value = this.setValue(SPELL_VALUES.Faith.healing);
        healFromSpell(this, target, value.amount, value.crit, this.type);
    }

    clearEffect(): void {
        this.hotCasts?.forEach((release, timer) => {
            release();
            timer.remove();
        });
        this.hotCasts?.clear();
        this.timer?.remove();
    }

    cleanup(): void {
        this.clearEffect();
        this.scene?.events.off("player:dead", this.clearEffect, this);
        super.cleanup();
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
