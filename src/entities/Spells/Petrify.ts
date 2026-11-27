import { SPELL_VALUES } from "@/lib/spellValues";
import { applyCC } from "@entities/Enemy/applyCC";
import { spellDefDefaults } from "@/types/game";
import type { SpellOptions, TargetType } from "@/types/game";
import type Enemy from "@entities/Enemy/Enemy";
import type { EffectValue } from "@entities/UI/StatusEffects";
import Spell from "./Spell";
import { playerEffectDuration } from "@helpers/playerEffectBonuses";

export const PETRIFY_TINT = 0x9aa3ad;

// Applies a frozen bane (#698): a full stun for its whole duration. Damage does
// not break it (maintainer decision). Boss duration resistance is applied by
// the effect (cc_duration_mult); the tint timer uses the same adjusted duration.
class Petrify extends Spell {
    public type = "magic";
    public duration: number = SPELL_VALUES.Petrify.duration;
    public value: Record<string, EffectValue> = {};
    // One clear-tint timer per frozen enemy; recasting refreshes it.
    public timers = new Map<Enemy, Phaser.Time.TimerEvent>();

    constructor(config: SpellOptions) {
        super({ name: "petrify", ...spellDefDefaults("Petrify"), ...config });
        this.hasAnimation = false;
        this.applyLevel();
    }

    applyLevel(): void {
        this.duration = playerEffectDuration(
            this.spellType,
            SPELL_VALUES.Petrify.duration,
            this.level
        );
    }

    effect(target: TargetType | undefined): void {
        const enemy = target as Enemy | undefined;
        if (!enemy?.alive) return;
        // One instance per enemy: a recast refreshes it.
        enemy.effects.apply({
            id: "petrify",
            source: this,
            durationMs: this.duration * 1000,
            onConsumed: () => this.onConsumed(enemy),
        });
        enemy.monster.setTint(PETRIFY_TINT);
        this.timers.get(enemy)?.remove();
        this.timers.set(
            enemy,
            this.scene.time.addEvent({
                delay: applyCC(enemy, this.duration) * 1000 + 1, // after the bane expires
                callback: this.clearEffect,
                callbackScope: this,
                args: [enemy],
            })
        );
    }

    onConsumed(enemy: Enemy): void {
        this.timers.get(enemy)?.remove();
        this.clearEffect(enemy);
    }

    clearEffect(enemy: Enemy): void {
        this.timers.delete(enemy);
        if (!enemy.alive) return;
        if (!enemy.effects.has("petrify")) enemy.monster.clearTint();
    }

    cleanup(): void {
        // Removed timers never run clearEffect, so thaw the tint here.
        this.timers.forEach((timer, enemy) => {
            timer.remove();
            if (enemy.alive) enemy.monster.clearTint();
        });
        this.timers.clear();
        super.cleanup();
    }

    // Spell calls these inside super(), before subclass fields exist; no sheet.
    setAnimation(): void {}
    animationUpdate(): void {}
}

export default Petrify;
