import SecondDawnVfx from "./SecondDawnVfx";
import Boon from "./Boon";
import store from "@store";
import type { GameSceneLike } from "@/types/scene";
import type Enemy from "@entities/Enemy/Enemy";
import { spellSource } from "@entities/Enemy/events";
import { SPELL_VALUES, secondDawnHealing } from "@/lib/spellValues";
import { levelFactor } from "@/lib/levelScaling";
import { spellDefDefaults, type SpellOptions } from "@/types/game";
import { restartEffectTimer } from "@entities/UI/restartEffectTimer";

class SecondDawn extends Boon {
    public duration = SPELL_VALUES.SecondDawn.duration;
    public healPct = SPELL_VALUES.SecondDawn.heal_pct;
    public value = {};
    private expiry?: Phaser.Time.TimerEvent;
    private vfx?: SecondDawnVfx;
    private burst?: SecondDawnVfx;
    private release?: () => void;

    constructor(config: SpellOptions) {
        super({
            name: "seconddawn",
            ...spellDefDefaults("SecondDawn"),
            cooldownDelay: true,
            ...config,
        });
        this.hasAnimation = false;
        this.applyLevel();
    }

    applyLevel(): void {
        this.duration =
            SPELL_VALUES.SecondDawn.duration * levelFactor(this.spellType, "duration", this.level);
        this.healPct =
            SPELL_VALUES.SecondDawn.heal_pct * levelFactor(this.spellType, "heal_pct", this.level);
    }

    checkReady(): boolean {
        // Global spell re-enabling/resource changes must not allow a second
        // armed protection while the detonation cooldown is still deferred.
        return !this.vfx && super.checkReady();
    }

    effect(): void {
        const health = this.player.health;
        if (!("registerLethalInterceptor" in health)) return;
        this.endEffect();
        this.burst?.cleanup();
        this.burst = undefined;
        const visual = new SecondDawnVfx(this.scene, this.player);
        this.vfx = visual;
        this.player.boons.addEffect(this);
        const detonate = () => this.detonate(visual);
        this.release = health.registerLethalInterceptor(detonate);
        this.expiry = this.scene.time.delayedCall(this.duration * 1000, detonate);
        this.scene.events.once("player:dead", this.endEffect, this);
    }

    private detonate(visual: SecondDawnVfx): void {
        // The visual also identifies this cast. A stale callback from an expired,
        // cancelled or replaced cast must not consume the current protection.
        if (this.vfx !== visual) return;
        this.vfx = undefined;
        this.endEffect();
        this.cooldownTimer = this.setCooldown();
        this.monitorSpell();
        this.burst = visual;
        // Consume before refresh so the protection cannot refresh itself.
        this.player.boons.refreshActive();
        const stats = this.player.banes.modify(store.getState().game.stats);
        const health = this.player.health;
        const healing = secondDawnHealing(health.stats.max, stats.magic_power ?? 0, this.level);
        visual.trigger(health.stats.max > 0 ? healing / health.stats.max : 0);
        health.adjustValue(healing, "heal", false);
        this.damageNearby();
    }

    private damageNearby(): void {
        // Town has no enemy group, but natural expiry must still heal safely.
        const group = (this.scene as GameSceneLike).enemies;
        const enemies = ((group?.getChildren() ?? []) as Enemy[]).filter(
            (enemy) =>
                enemy.alive &&
                enemy.active &&
                Math.hypot(enemy.x - this.player.x, enemy.y - this.player.y) <=
                    SPELL_VALUES.SecondDawn.radius
        );
        if (!enemies.length) return;
        const value = this.setValue(SPELL_VALUES.SecondDawn.damage);
        for (const enemy of enemies) {
            enemy.hit({
                power: value.amount,
                type: "magic",
                crit: value.crit,
                source: spellSource(this.spellType),
            });
        }
    }

    refreshDuration(): void {
        restartEffectTimer(this.expiry);
    }

    endEffect(): void {
        this.vfx?.cleanup();
        this.vfx = undefined;
        this.release?.();
        this.release = undefined;
        this.expiry?.remove();
        this.expiry = undefined;
        this.scene?.events.off("player:dead", this.endEffect, this);
        this.player.boons.timers[this.name]?.remove();
        delete this.player.boons.timers[this.name];
        if (this.player.boons.contains(this)) this.player.boons.removeEffect(this);
    }

    cleanup(): void {
        this.burst?.cleanup();
        this.burst = undefined;
        this.endEffect();
        super.cleanup();
    }
    setAnimation(): void {}
    animationUpdate(): void {}
}
export default SecondDawn;
