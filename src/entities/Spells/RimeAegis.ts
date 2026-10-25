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

interface RimeAegisValue {
    [key: string]: EffectValue;
    speed: (baseSpeed: number) => number;
}

const RING_TINT = 0x9fd8ff;

// A frost ward: adds its absorb to the player's shield and, while any shield is
// up, every enemy that hits the player is slowed. The ward ends on depletion or
// after its duration; either way the whole combined pool is gone, and the
// cooldown starts then. As a spell it doubles as the slow bane on attackers.
class RimeAegis extends Spell {
    public readonly cc = "slow";
    public type: string;
    // The slow's duration (the Spell-as-bane contract); the ward's is wardDuration.
    public duration: number;
    public wardDuration: number;
    public slow: number;
    public value: RimeAegisValue;
    private warded = false;
    private expiry?: Phaser.Time.TimerEvent;
    private ring?: Phaser.GameObjects.Graphics;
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
        this.value = { speed: () => 0 };
        this.applyLevel();
    }

    applyLevel(): void {
        this.slow = SPELL_VALUES.RimeAegis.slow * levelFactor(this.spellType, "slow", this.level);
        const slow = this.slow;
        this.value = { speed: (baseSpeed: number) => -baseSpeed * slow };
    }

    effect(): void {
        const shield = this.player.shield;
        const { amount } = this.setValue(SPELL_VALUES.RimeAegis.shield);
        this.release();
        // Added to whatever shield is up; Shield.setValue keeps the health-based cap.
        shield.adjustValue(Math.ceil(amount));
        this.warded = true;
        shield.once("shield:depleted", this.end, this);
        this.scene.events.on("player:damaged", this.onDamaged, this);
        this.expiry = this.scene.time.addEvent({
            delay: this.wardDuration * 1000,
            callback: this.expire,
            callbackScope: this,
        });
        this.showRing();
    }

    // Duration over: the entire combined pool (carried-over shield included) clears.
    private expire(): void {
        this.expiry = undefined;
        if (!this.warded) return;
        // Clearing fires "shield:depleted", which ends the ward; end() is idempotent.
        this.player.shield.setValue(0);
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

    // Any hit from an enemy while shield remains, including the one that depletes it.
    // Damage with no attacker (DoT ticks) never slows.
    private onDamaged(incoming: IncomingDamage): void {
        if (!this.warded || !this.player.hasShield()) return;
        const { attacker } = incoming;
        if (!attacker?.alive) return;
        attacker.banes.addEffect(this);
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
        if (enemy.alive && !enemy.banes.contains(this)) enemy.monster.clearTint();
    }

    onSlowConsumed(enemy: Enemy): void {
        this.tintTimers.get(enemy)?.remove();
        this.clearChill(enemy);
    }

    private showRing(): void {
        this.ring?.destroy();
        const { x, y } = this.player.centre();
        const ring = this.scene.add
            .graphics({ x: x - this.player.x, y: y - this.player.y })
            .setDepth(1001);
        ring.fillStyle(RING_TINT, 0.18);
        ring.fillCircle(0, 0, 22);
        ring.lineStyle(2, RING_TINT, 0.9);
        ring.strokeCircle(0, 0, 22);
        this.player.add(ring);
        this.ring = ring;
    }

    // Releases everything the running ward registered. Idempotent.
    private release(): void {
        this.expiry?.remove();
        this.expiry = undefined;
        this.scene?.events.off("player:damaged", this.onDamaged, this);
        this.player.shield.off("shield:depleted", this.end, this);
        this.ring?.destroy();
        this.ring = undefined;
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
