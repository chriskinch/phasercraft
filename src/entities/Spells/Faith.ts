import { SPELL_VALUES } from "@/lib/spellValues";
import Spell from "./Spell";
import { healFromSpell } from "./spellHealAugments";
import { spellDefDefaults } from "@/types/game";
import type { SpellOptions } from "@/types/game";
import type Player from "@entities/Player/Player";
import { playerEffectDuration } from "@helpers/playerEffectBonuses";
import { spellSource } from "@entities/Enemy/events";
import type Enemy from "@entities/Enemy/Enemy";
import type Health from "@entities/Resources/Health";
import type { GameSceneLike } from "@/types/scene";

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

    // Zeal: a tick that finds the player at full health hits the nearest living
    // enemy within `rangePx` for the tick's amount instead. It is not a heal, so it skips
    // `healFromSpell` and never feeds Radiance; ticks below full heal as usual.
    overTimeEffect(target: Player): void {
        const value = this.setValue(SPELL_VALUES.Faith.healing);
        const zeal = this.augmentParams("zeal");
        if (zeal && this.atFullHealth(target)) {
            const enemy = this.nearestEnemy(target, zeal.rangePx);
            if (enemy) {
                enemy.hit({
                    power: value.amount,
                    type: "magic",
                    crit: value.crit,
                    source: spellSource(this.spellType),
                });
            }
            return;
        }
        // Steadfast: the tick also shields for `shieldPct` of its heal (the amount
        // rolled, shielded even when it overheals), up to `shieldMaxHpPct` of max
        // health. One conversion: what Radiance already shielded from this tick's
        // overheal counts toward it, so the same heal is never shielded twice.
        const steadfast = this.augmentParams("steadfast");
        const shieldBefore = steadfast ? target.shieldValue() : 0;
        healFromSpell(this, target, value.amount, value.crit, this.type);
        if (steadfast) {
            const converted = target.shieldValue() - shieldBefore;
            target.topUpShield(
                steadfast.shieldMaxHpPct,
                (value.amount * steadfast.shieldPct) / 100 - converted
            );
        }
    }

    private atFullHealth(target: Player): boolean {
        const { value, max } = (target.health as Health).stats;
        return value >= max;
    }

    private nearestEnemy(from: Player, range: number): Enemy | undefined {
        let best: Enemy | undefined;
        let bestDistance = range;
        for (const enemy of (this.scene as GameSceneLike).enemies.getChildren() as Enemy[]) {
            if (!enemy.alive || !enemy.active) continue;
            const distance = Math.hypot(enemy.x - from.x, enemy.y - from.y);
            if (distance <= bestDistance) {
                best = enemy;
                bestDistance = distance;
            }
        }
        return best;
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
