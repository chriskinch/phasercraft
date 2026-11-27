import { SPELL_VALUES } from "@/lib/spellValues";
import { levelFactor } from "@/lib/levelScaling";
import Spell from "./Spell";
import { spellDefDefaults } from "@/types/game";
import type { SpellOptions } from "@/types/game";
import type Enemy from "@entities/Enemy/Enemy";
import type { IncomingDamage } from "@entities/Player/Player";
import type { EffectValue } from "@entities/UI/StatusEffects";
import { applyCC } from "@entities/Enemy/applyCC";
import { FROSTBOLT_TINT } from "./Frostbolt";
import { playerEffectDuration } from "@helpers/playerEffectBonuses";

interface RimeAegisValue {
    [key: string]: EffectValue;
    speed: (baseSpeed: number) => number;
    attack_speed: (interval: number) => number;
}

const OUTLINE_COLOUR = 0x2f7bff;

// A frost ward: adds its own absorb on top of the player's shield and, while that
// portion lasts, every enemy that hits the player is slowed and attacks half as
// fast. Rime's portion is spent first. The ward ends when its portion is spent or
// after its duration (only what is left of it is removed; other shields keep their
// own lifetime), and the cooldown starts then. Attackers get its `rime-aegis` slow.
class RimeAegis extends Spell {
    public type: string;
    // The slow's duration; the ward's is wardDuration.
    public duration: number;
    public wardDuration: number;
    public slow: number;
    public value: RimeAegisValue;
    private warded = false;
    private expiry?: Phaser.Time.TimerEvent;
    private outline?: Phaser.Filters.Controller;
    // What is left of Rime's own absorb, and the shield value last seen.
    private portion = 0;
    private lastShield = 0;
    private tintTimers = new Map<Enemy, Phaser.Time.TimerEvent>();

    constructor(config: SpellOptions) {
        const defaults = {
            name: "rimeaegis",
            ...spellDefDefaults("RimeAegis"),
            type: "magic",
            cooldownDelay: true,
        };
        super({ ...defaults, ...config });
        this.hasAnimation = false;
        this.type = "magic";
        this.duration = SPELL_VALUES.RimeAegis.slowDuration;
        this.wardDuration = SPELL_VALUES.RimeAegis.duration;
        this.slow = SPELL_VALUES.RimeAegis.slow;
        this.value = { speed: () => 0, attack_speed: () => 0 };
        this.applyLevel();
    }

    applyLevel(): void {
        // `duration` is a declared aspect with no curve, so the factor stays 1 (fixed 10 s).
        this.wardDuration = playerEffectDuration(
            this.spellType,
            SPELL_VALUES.RimeAegis.duration,
            this.level
        );
        this.slow = SPELL_VALUES.RimeAegis.slow * levelFactor(this.spellType, "slow", this.level);
        // The attacker chill: CC the player applies (no level curve).
        this.duration = playerEffectDuration(
            this.spellType,
            SPELL_VALUES.RimeAegis.slowDuration,
            this.level,
            undefined,
            "slowDuration"
        );
        const slow = this.slow;
        // Attack speed is the interval between attacks: cutting it by `attackSlow` stretches
        // the interval by 1 / (1 - attackSlow) (50% = twice as long). Not level-scaled.
        const stretch = 1 / (1 - SPELL_VALUES.RimeAegis.attackSlow) - 1;
        this.value = {
            speed: (baseSpeed: number) => -baseSpeed * slow,
            attack_speed: (interval: number) => interval * stretch,
        };
    }

    effect(): void {
        const shield = this.player.shield;
        const { amount } = this.setValue(SPELL_VALUES.RimeAegis.shield);
        this.release();
        // Its own portion: whatever the cap lets in on top of the shield already up.
        const before = shield.getValue();
        shield.adjustValue(Math.ceil(amount));
        this.lastShield = shield.getValue();
        this.portion = this.lastShield - before;
        this.warded = true;
        shield.on("change", this.onShieldChange, this);
        this.scene.events.on("player:damaged", this.onDamaged, this);
        this.expiry = this.scene.time.addEvent({
            delay: this.wardDuration * 1000,
            callback: this.expire,
            callbackScope: this,
        });
        this.showOutline();
        if (this.portion <= 0) this.end();
    }

    // Damage spends Rime's portion first, so the shield falling by `d` costs it `d`
    // until it is gone; the ward ends with it. Rises (another shield cast) are not Rime's.
    private onShieldChange(): void {
        const value = this.player.shield.getValue();
        const spent = Math.max(0, this.lastShield - value);
        this.lastShield = value;
        this.portion = Math.min(this.portion - spent, value);
        if (this.portion <= 0) this.end();
    }

    // Duration over: remove only what is left of Rime's own portion.
    private expire(): void {
        this.expiry = undefined;
        if (!this.warded) return;
        // The change listener sees the drop and ends the ward; end() is idempotent.
        this.player.shield.adjustValue(-this.portion);
        this.end();
    }

    // Ward over (depleted or expired): the cooldown starts now.
    end(): void {
        if (!this.warded) return;
        this.warded = false;
        this.release();
        this.cooldownTimer = this.setCooldown();
        this.monitorSpell();
    }

    // Any hit from an enemy while Rime's portion remains, including the one that spends it.
    // Damage with no attacker (DoT ticks) never slows.
    private onDamaged(incoming: IncomingDamage): void {
        if (!this.warded || this.portion <= 0) return;
        const { attacker } = incoming;
        if (!attacker?.alive) return;
        attacker.effects.apply({
            id: "rime-aegis",
            source: this,
            durationMs: this.duration * 1000,
            stats: this.value,
            onConsumed: () => this.onSlowConsumed(attacker),
        });
        attacker.monster.setTint(FROSTBOLT_TINT);
        this.tintTimers.get(attacker)?.remove();
        const timer = this.scene.time.addEvent({
            delay: applyCC(attacker, this.duration) * 1000 + 1, // After the bane expires
            callback: () => this.clearChill(attacker),
        });
        this.tintTimers.set(attacker, timer);
    }

    private clearChill(enemy: Enemy): void {
        this.tintTimers.delete(enemy);
        if (enemy.alive && !enemy.effects.has("rime-aegis")) enemy.monster.clearTint();
    }

    onSlowConsumed(enemy: Enemy): void {
        this.tintTimers.get(enemy)?.remove();
        this.clearChill(enemy);
    }

    // A thick blue outline around the player's sprite (WebGL filter; no outline on the
    // canvas renderer, where filters do not exist).
    private showOutline(): void {
        const { hero } = this.player;
        this.removeOutline();
        hero.enableFilters();
        this.outline = hero.filters?.internal.addGlow(OUTLINE_COLOUR, 10, 0, 1, false, 10, 4);
    }

    private removeOutline(): void {
        if (!this.outline) return;
        this.player.hero.filters?.internal.remove(this.outline);
        this.outline = undefined;
    }

    // Releases everything the running ward registered. Idempotent.
    private release(): void {
        this.expiry?.remove();
        this.expiry = undefined;
        this.scene?.events.off("player:damaged", this.onDamaged, this);
        this.player.shield.off("change", this.onShieldChange, this);
        this.removeOutline();
    }

    cleanup(): void {
        this.warded = false;
        this.release();
        this.tintTimers.forEach((timer) => timer.remove());
        this.tintTimers.clear();
        super.cleanup();
    }

    setAnimation(): void {}
    animationUpdate(): void {}
}

export default RimeAegis;
