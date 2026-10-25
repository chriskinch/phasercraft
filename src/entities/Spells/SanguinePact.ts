import { SPELL_VALUES } from "@/lib/spellValues";
import Boon from "./Boon";
import { spellDefDefaults } from "@/types/game";
import { levelFactor, scaleEffect } from "@/lib/levelScaling";
import type { SpellOptions } from "@/types/game";
import type { EffectValue } from "@entities/UI/StatusEffects";

// Index signature lets the concrete stat-modifier map satisfy the
// `Record<string, EffectValue>` that StatusEffects (Boons/Banes) consumes.
interface SanguinePactValue {
    [key: string]: EffectValue;
    attack_power: (baseAttackPower: number) => number;
    magic_power: (baseMagicPower: number) => number;
}

const PACT_TINT = 0xaa1122;

// HP paid on cast: `share` of current health rounded up, capped so the player
// keeps at least 1 HP (so 0 at 1 HP: the pact still casts, for free).
export const sanguinePactCost = (current: number, share: number): number =>
    Math.max(0, Math.min(Math.ceil(current * share), current - 1));

// Self-cast blood boon: pays a share of current health (never lethal, pays
// straight to health so shields don't soak it) for an attack/magic power boon.
class SanguinePact extends Boon {
    public type: string;
    public duration: number;
    public value: SanguinePactValue;
    public timer: Phaser.Time.TimerEvent | undefined;
    // L1 values; applyLevel() derives duration/value from them.
    private baseDuration!: number;
    private baseValue!: SanguinePactValue;

    constructor(config: SpellOptions) {
        const defaults = {
            name: "sanguinepact",
            ...spellDefDefaults("SanguinePact"),
            type: "magical",
            duration: SPELL_VALUES.SanguinePact.duration,
            value: SPELL_VALUES.SanguinePact.modifiers,
        };

        super({ ...defaults, ...config });

        this.hasAnimation = false;
        this.type = "magical";
        this.duration = SPELL_VALUES.SanguinePact.duration;
        this.value = SPELL_VALUES.SanguinePact.modifiers;
        this.baseDuration = this.duration;
        this.baseValue = this.value;
        this.applyLevel();
    }

    applyLevel(): void {
        this.duration = this.baseDuration * levelFactor(this.spellType, "duration", this.level);
        this.value = scaleEffect(this.spellType, this.baseValue, this.level);
    }

    effect(): void {
        const { health } = this.player;
        const cost = sanguinePactCost(health.getValue(), SPELL_VALUES.SanguinePact.hpCost);
        if (cost > 0) health.adjustValue(-cost, "physical", false);

        this.player.boons.addEffect(this);
        this.player.hero.setTint(PACT_TINT);

        this.timer?.remove();
        this.timer = this.scene.time.addEvent({
            delay: this.duration * 1000 + 1, // Extra ms to ensure effect is over before clearing
            callback: this.clearEffect,
            callbackScope: this,
        });
    }

    clearEffect(): void {
        if (!this.player.boons.contains(this)) this.player.hero.clearTint();
    }

    cleanup(): void {
        this.timer?.remove();
        this.timer = undefined;
        super.cleanup();
    }

    setAnimation(): void {}
    animationUpdate(): void {}
}

export default SanguinePact;
