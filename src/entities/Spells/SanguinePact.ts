import { restartEffectTimer } from "@entities/UI/restartEffectTimer";
import { SPELL_VALUES } from "@/lib/spellValues";
import Boon from "./Boon";
import { healFromSpell } from "./spellHealAugments";
import { spellDefDefaults } from "@/types/game";
import { scaleEffect } from "@/lib/levelScaling";
import type { SpellOptions } from "@/types/game";
import type { EffectValue } from "@entities/UI/StatusEffects";
import { PLAYER_DAMAGE_DEALT } from "@entities/Enemy/events";
import type { PlayerDamageEvent } from "@entities/Enemy/events";
import { playerBoonDuration } from "@helpers/playerEffectBonuses";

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
// straight to health so shields don't soak it) for an attack/magic power boon
// and, while it lasts, lifesteal: heals a share of every player or minion hit's damage
// (including DoTs; PLAYER_DAMAGE_DEALT `amount`, health actually removed).
class SanguinePact extends Boon {
    public readonly healingReceivedMultiplier = SPELL_VALUES.SanguinePact.healingReceivedMultiplier;
    public type: string;
    public duration: number;
    public value: SanguinePactValue;
    public timer: Phaser.Time.TimerEvent | undefined;
    // L1 values; applyLevel() derives duration/value from them.
    private baseDuration!: number;
    private baseValue!: SanguinePactValue;
    // Scene emitter the lifesteal listener is on (kept so cleanup() can release
    // it after Phaser has cleared `this.scene`).
    private lifestealEvents: Phaser.Events.EventEmitter | undefined;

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
        this.duration = playerBoonDuration(this.spellType, this.baseDuration, this.level);
        this.value = scaleEffect(this.spellType, this.baseValue, this.level);
    }

    refreshDuration(): void {
        restartEffectTimer(this.timer);
    }

    effect(): void {
        const { health } = this.player;
        const cost = sanguinePactCost(health.getValue(), SPELL_VALUES.SanguinePact.hpCost);
        if (cost > 0) health.adjustValue(-cost, "physical", false);

        this.player.boons.addEffect(this);
        this.player.hero.setTint(PACT_TINT);

        this.startLifesteal();

        this.timer?.remove();
        this.timer = this.scene.time.addEvent({
            delay: this.duration * 1000 + 1, // Extra ms to ensure effect is over before clearing
            callback: this.clearEffect,
            callbackScope: this,
        });
    }

    private startLifesteal(): void {
        this.stopLifesteal();
        this.lifestealEvents = this.scene.events;
        this.lifestealEvents.on(PLAYER_DAMAGE_DEALT, this.onDamageDealt, this);
    }

    private stopLifesteal(): void {
        this.lifestealEvents?.off(PLAYER_DAMAGE_DEALT, this.onDamageDealt, this);
        this.lifestealEvents = undefined;
    }

    private onDamageDealt(event: PlayerDamageEvent): void {
        const heal = event.amount * SPELL_VALUES.SanguinePact.lifesteal;
        if (heal > 0) healFromSpell(this, this.player, heal, false);
    }

    clearEffect(): void {
        this.stopLifesteal();
        if (!this.player.boons.contains(this)) this.player.hero.clearTint();
    }

    cleanup(): void {
        this.stopLifesteal();
        this.timer?.remove();
        this.timer = undefined;
        super.cleanup();
    }

    setAnimation(): void {}
    animationUpdate(): void {}
}

export default SanguinePact;
