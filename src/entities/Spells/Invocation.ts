import { restartEffectTimer } from "@entities/UI/restartEffectTimer";
import { resourceRestorationTick } from "@/lib/resourceRestoration";
import { costResource } from "@/lib/spellCost";
import { SPELL_VALUES } from "@/lib/spellValues";
import Boon from "./Boon";
import type Spell from "./Spell";
import { spellDefDefaults } from "@/types/game";
import { levelFactor } from "@/lib/levelScaling";
import type { SpellOptions } from "@/types/game";
import type { EffectValue } from "@entities/UI/StatusEffects";
import { playerBoonDuration } from "@helpers/playerEffectBonuses";

// Index signature lets the concrete stat-modifier map satisfy the
// `Record<string, EffectValue>` that StatusEffects (Boons/Banes) consumes.
interface InvocationValue {
    [key: string]: EffectValue;
}

class Invocation extends Boon {
    public type!: string;
    public duration!: number;
    public value!: InvocationValue;
    public timer!: Phaser.Time.TimerEvent;
    public restorationTimer?: Phaser.Time.TimerEvent;
    // L1 values; applyLevel() derives duration/value from them.
    private baseDuration!: number;
    private baseValue!: InvocationValue;
    // Set by effect() when Surge made this cast instant (no channel, no root);
    // clearEffect() then leaves the player's movement and state alone.
    private unchannelled = false;

    constructor(config: SpellOptions) {
        const defaults = {
            name: "invocation",
            ...spellDefDefaults("Invocation"),
            type: "magic",
            duration: SPELL_VALUES.Invocation.duration,
            value: {},
        };

        super({ ...defaults, ...config });
        this.hasAnimation = false;
        // Modelled as a channel: the controller roots the player, shows the
        // cast bar, and breaks it on move/hit/new cast. The channel runs for
        // exactly as long as the buff it applies, so the cast bar and the root
        // last the whole effect — derive it from `duration` (defaults or an
        // override) so the two can never drift.
        this.baseDuration = this.duration;
        this.baseValue = this.value;
        this.applyLevel();
        this.scene.events.on("spell:cast", this.onSpellCast, this);
    }

    // Echo: every other spell cast takes a little off Invocation's cooldown.
    // Read live so a passive swapped mid-run applies on the next cast; the
    // augment is absent unless Invocation is in the loadout and Echo slotted.
    onSpellCast(cast: Spell): void {
        if (cast === this) return;
        const echo = this.augmentParams("echo");
        if (echo) this.reduceCooldown(echo.cooldownCutSec);
    }

    // Surge: no channel, so no cast bar or root. Read live (the controller asks
    // at each cast) so a passive swapped mid-run applies on the next cast.
    channelTime(): number {
        return this.augmentParams("surge") ? 0 : (this.channelDuration ?? 0);
    }

    applyLevel(): void {
        this.duration = playerBoonDuration(
            this.spellType,
            this.baseDuration,
            this.level,
            SPELL_VALUES.Invocation.durationTick
        );
        this.channelDuration = this.duration;
        this.value = this.baseValue;
    }

    refreshDuration(): void {
        restartEffectTimer(this.timer);
        restartEffectTimer(this.restorationTimer);
    }

    effect(): void {
        this.timer?.remove();
        this.restorationTimer?.remove();
        this.restorationTimer = this.scene.time.addEvent({
            delay: SPELL_VALUES.Invocation.interval * 1000,
            repeat: Math.round(this.duration / SPELL_VALUES.Invocation.interval) - 1,
            callback: resourceRestorationTick(
                () =>
                    SPELL_VALUES.Invocation.resourcePerSecond[
                        costResource(this.player.resource.name)
                    ] *
                    SPELL_VALUES.Invocation.interval *
                    levelFactor(this.spellType, "resource_regen_value", this.level),
                (amount) => this.player.resource.adjustValue(amount)
            ),
        });
        this.player.boons.addEffect(this);
        this.player.hero.setTint(0x8bc2f8);

        const timer_config = {
            delay: this.duration * 1000 + 1, // Extra ms to ensure effect is over before clearing
            callback: this.clearEffect,
            callbackScope: this,
        };
        this.timer = this.scene.time.addEvent(timer_config);

        // Surge: the regen runs its full duration unrooted and unbreakable;
        // other spells (and movement) stay available throughout.
        this.unchannelled = this.channelTime() === 0;
        if (this.unchannelled) return;

        // Also root the player until the channel ends or is broken; the
        // CastingController calls interruptChannel on move/hit/new cast.
        this.player.body.setMaxVelocity(10);
        this.player.root();
    }

    // Channel broken early — end the buff and restore the player just like a
    // natural end, so the effect never outlives the channel.
    interruptChannel(): void {
        this.clearEffect();
    }

    clearEffect(): void {
        // Reachable twice for one cast (an early channel break and the
        // natural-end timer), so keep it idempotent.
        // Cancel the pending natural-end timer: without this, breaking the
        // channel early leaves it to fire later and force-idle the player
        // mid-action.
        if (this.timer) this.timer.remove();
        this.restorationTimer?.remove();
        this.restorationTimer = undefined;
        // End the regen buff now. The boon carries its own duration timer, so
        // an early break must remove it here — otherwise the buff runs to the
        // full duration after the channel is already gone.
        this.player.boons.removeEffect(this);
        this.player.hero.clearTint();
        // A Surge cast never rooted the player, so don't force-idle them
        // mid-action or touch their velocity cap.
        if (this.unchannelled) {
            this.unchannelled = false;
            return;
        }
        this.player.idle();
        // Set player stats back to normal.
        this.player.body.setMaxVelocity(10000);
    }

    cleanup(): void {
        this.scene?.events.off("spell:cast", this.onSpellCast, this);
        this.timer?.remove();
        this.restorationTimer?.remove();
        super.cleanup();
    }

    setAnimation(): void {}
    animationUpdate(): void {}
}

export default Invocation;
