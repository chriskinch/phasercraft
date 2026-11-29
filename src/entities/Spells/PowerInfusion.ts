import { restartEffectTimer } from "@entities/UI/restartEffectTimer";
import { resourceRestorationTick } from "@/lib/resourceRestoration";
import { costResource } from "@/lib/spellCost";
import { SPELL_VALUES } from "@/lib/spellValues";
import Boon from "./Boon";
import { spellDefDefaults } from "@/types/game";
import { levelFactor, scaleEffect } from "@/lib/levelScaling";
import type { SpellOptions } from "@/types/game";
import type { EffectValue } from "@entities/UI/StatusEffects";
import { playerBoonDuration } from "@helpers/playerEffectBonuses";
import { playerAugments } from "@helpers/playerAugments";
import { sharedPowerModifiers } from "@/lib/augments";
import type { GameSceneLike } from "@/types/scene";
import type Minion from "@entities/Minion/Minion";

// Index signature lets the concrete stat-modifier map satisfy the
// `Record<string, EffectValue>` that StatusEffects (Boons/Banes) consumes.
interface PowerInfusionValue {
    [key: string]: EffectValue;
    critical_chance: number;
    attack_power: (baseAttackPower: number) => number;
    magic_power: (baseMagicPower: number) => number;
    speed: (baseSpeed: number) => number;
}

class PowerInfusion extends Boon {
    public type: string;
    public duration: number;
    public value: PowerInfusionValue;
    public timer!: Phaser.Time.TimerEvent;
    public restorationTimer?: Phaser.Time.TimerEvent;
    // L1 values; applyLevel() derives duration/value from them.
    private baseDuration!: number;
    private baseValue!: PowerInfusionValue;
    // Minions holding this cast's Shared Power share (snapshotted at cast).
    private shared?: Set<Minion>;

    constructor(config: SpellOptions) {
        const defaults = {
            name: "powerinfusion",
            ...spellDefDefaults("PowerInfusion"),
            type: "magical",
            duration: SPELL_VALUES.PowerInfusion.duration,
            value: SPELL_VALUES.PowerInfusion.modifiers,
        };

        super({ ...defaults, ...config });

        this.hasAnimation = false;
        this.type = "magical";
        this.duration = SPELL_VALUES.PowerInfusion.duration;
        this.value = SPELL_VALUES.PowerInfusion.modifiers;
        this.baseDuration = this.duration;
        this.baseValue = this.value;
        this.applyLevel();
    }

    applyLevel(): void {
        this.duration = playerBoonDuration(
            this.spellType,
            this.baseDuration,
            this.level,
            SPELL_VALUES.PowerInfusion.durationTick
        );
        this.value = scaleEffect(this.spellType, this.baseValue, this.level);
    }

    refreshDuration(): void {
        restartEffectTimer(this.timer);
        restartEffectTimer(this.restorationTimer);
        for (const minion of this.shared ?? []) minion.refreshBoon(this);
    }

    effect(): void {
        this.timer?.remove();
        this.restorationTimer?.remove();
        this.restorationTimer = this.scene.time.addEvent({
            delay: SPELL_VALUES.PowerInfusion.interval * 1000,
            repeat: Math.round(this.duration / SPELL_VALUES.PowerInfusion.interval) - 1,
            callback: resourceRestorationTick(
                () =>
                    SPELL_VALUES.PowerInfusion.resourcePerSecond[
                        costResource(this.player.resource.name)
                    ] * levelFactor(this.spellType, "resource_regen_value", this.level),
                (amount) => this.player.resource.adjustValue(amount)
            ),
        });
        this.player.boons.addEffect(this);
        this.shareWithMinions();
        this.player.hero.setTint(0xffff66);

        const timer_config = {
            delay: this.duration * 1000 + 1, // Extra ms to ensure effect is over before clearing
            callback: this.clearEffect,
            callbackScope: this,
        };
        this.timer = this.scene.time.addEvent(timer_config);
    }

    // Shared Power (legendary, read live): every living minion and the pet get
    // the same bonuses for the same duration. Minions summoned after the cast
    // do not get them (a cast-time snapshot of who is in the army).
    private shareWithMinions(): void {
        this.releaseShared();
        const stats = sharedPowerModifiers(playerAugments(), this.value);
        if (!stats) return;
        const allies = (this.scene as GameSceneLike).allies;
        for (const minion of allies?.query() ?? []) {
            minion.applyBoon(this, this.duration * 1000, stats);
            (this.shared ??= new Set()).add(minion);
        }
    }

    private releaseShared(): void {
        for (const minion of this.shared ?? []) minion.removeBoon(this);
        this.shared?.clear();
    }

    clearEffect(): void {
        this.releaseShared();
        this.restorationTimer?.remove();
        this.restorationTimer = undefined;
        if (!this.player.boons.contains(this)) this.player.hero.clearTint();
    }

    cleanup(): void {
        this.timer?.remove();
        this.restorationTimer?.remove();
        this.releaseShared();
        super.cleanup();
    }

    setAnimation(): void {}
    animationUpdate(): void {}
}

export default PowerInfusion;
