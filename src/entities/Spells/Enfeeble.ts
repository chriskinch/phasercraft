import { SPELL_VALUES } from "@/lib/spellValues";
import Spell from "./Spell";
import { spellDefDefaults } from "@/types/game";
import { scaleEffect } from "@/lib/levelScaling";
import type { SpellOptions } from "@/types/game";
import type Enemy from "@entities/Enemy/Enemy";
import type { EffectValue } from "@entities/UI/StatusEffects";
import { playerEffectDuration } from "@helpers/playerEffectBonuses";
import { ENEMY_KILLED, type DeathContext } from "@entities/Enemy/death";
import type { GameSceneLike } from "@/types/scene";

// Enemies have a single `damage` stat (no attack_power/magic_power split), and
// it drives both their melee and ranged hits — so that is what Enfeeble cuts.
interface EnfeebleValue {
    [key: string]: EffectValue;
    damage: (baseDamage: number) => number;
}

export const ENFEEBLE_TINT = 0xaa66cc;

class Enfeeble extends Spell {
    public type: string;
    public duration: number;
    public value: EnfeebleValue;
    // One clear-tint timer per debuffed enemy; recasting on another enemy
    // must not cancel the first one's (it would stay tinted forever).
    public timers = new Map<Enemy, Phaser.Time.TimerEvent>();
    // L1 values; applyLevel() derives duration/value from them.
    private baseDuration!: number;
    private baseValue!: EnfeebleValue;

    constructor(config: SpellOptions) {
        const defaults = {
            name: "enfeeble",
            ...spellDefDefaults("Enfeeble"),
            type: "magic",
            duration: SPELL_VALUES.Enfeeble.duration,
            value: SPELL_VALUES.Enfeeble.modifiers,
        };

        super({ ...defaults, ...config });
        this.type = "magic";
        this.duration = SPELL_VALUES.Enfeeble.duration;
        this.value = SPELL_VALUES.Enfeeble.modifiers;
        this.baseDuration = this.duration;
        this.baseValue = this.value;
        this.applyLevel();
        // Contagion: released in cleanup().
        this.scene.events.on(ENEMY_KILLED, this.onEnemyKilled, this);
    }

    applyLevel(): void {
        this.duration = playerEffectDuration(this.spellType, this.baseDuration, this.level);
        this.value = scaleEffect(this.spellType, this.baseValue, this.level);
    }

    effect(target: Enemy): void {
        target.effects.apply({
            id: "enfeeble",
            source: this,
            durationMs: this.duration * 1000,
            stats: this.value,
            // Withering (legendary): read live, so it applies from the next cast.
            damageTakenPct: this.augmentParams("withering")?.damageTakenPct,
            onConsumed: () => this.onConsumed(target),
        });
        target.monster.setTint(ENFEEBLE_TINT);

        this.timers.get(target)?.remove();
        const timer = this.scene.time.addEvent({
            delay: this.duration * 1000 + 1, // Extra ms to ensure the bane has expired first
            callback: this.clearEffect,
            callbackScope: this,
            args: [target],
        });
        this.timers.set(target, timer);
    }

    // Contagion (legendary): an Enfeebled enemy's death passes Enfeeble on to
    // the nearest `jumpTargets` living, non-Enfeebled enemies within `rangePx`
    // of the corpse, at full duration, through effect() (so Withering rides
    // along). Read live at the death. Applying Enfeeble deals no damage, so a
    // jump never kills and never re-enters this handler; a later death is its
    // own event, so jumps have no limit. Bosses spread and receive like any
    // enemy (Enfeeble has no boss rule).
    private onEnemyKilled(context: DeathContext): void {
        const contagion = this.augmentParams("contagion");
        if (!contagion || !context.banes.some((bane) => bane.name === "enfeeble")) return;
        // ENEMY_KILLED fires before the corpse leaves the group, so copy the
        // list and skip the dying enemy (and any other at zero health).
        const enemies = [
            ...((this.scene as GameSceneLike).enemies?.getChildren() ?? []),
        ] as Enemy[];
        const distance = (enemy: Enemy) => Math.hypot(enemy.x - context.x, enemy.y - context.y);
        enemies
            .filter(
                (enemy) =>
                    enemy.uuid !== context.id &&
                    enemy.alive &&
                    enemy.active !== false &&
                    enemy.health.getValue() > 0 &&
                    !enemy.effects.has("enfeeble") &&
                    distance(enemy) <= contagion.rangePx
            )
            .sort((a, b) => distance(a) - distance(b))
            .slice(0, contagion.jumpTargets)
            .forEach((enemy) => this.effect(enemy));
    }

    onConsumed(enemy: Enemy): void {
        this.timers.get(enemy)?.remove();
        this.clearEffect(enemy);
    }

    clearEffect(target: Enemy): void {
        this.timers.delete(target);
        // A dead/despawned enemy's banes are torn down with it; leave it alone.
        if (!target.alive) return;
        if (!target.effects.has("enfeeble")) target.monster.clearTint();
    }

    cleanup(): void {
        this.scene?.events.off(ENEMY_KILLED, this.onEnemyKilled, this);
        this.timers.forEach((timer) => timer.remove());
        this.timers.clear();
        super.cleanup();
    }

    animationUpdate(): void {
        if (this.target && "x" in this.target && "y" in this.target) {
            this.x = this.target.x as number;
            this.y = this.target.y as number;
        }
    }
}

export default Enfeeble;
