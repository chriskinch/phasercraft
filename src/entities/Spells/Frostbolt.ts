import { SPELL_VALUES, slowDurationPct, slowStrengthMultiplier } from "@/lib/spellValues";
import { scaledDuration } from "@/lib/levelScaling";
import Spell from "./Spell";
import { SPELL_DEFS, spellDefDefaults } from "@/types/game";
import type { SpellOptions } from "@/types/game";
import type Enemy from "@entities/Enemy/Enemy";
import type { EffectValue } from "@entities/UI/StatusEffects";
import { applyCC } from "@entities/Enemy/applyCC";
import { spellSource } from "@entities/Enemy/events";
import { playerEffectBonuses, playerEffectDuration } from "@helpers/playerEffectBonuses";
import { playerSchoolBonuses } from "@helpers/playerAugments";
import type { PierceTarget } from "@entities/Weapons/Projectile";
import type { GameSceneLike } from "@/types/scene";

// Index signature lets the concrete stat-modifier map satisfy the
// `Record<string, EffectValue>` that an effect's stats take.
interface FrostboltValue {
    [key: string]: EffectValue;
    speed: (baseSpeed: number) => number;
}

export const FROSTBOLT_TINT = 0x9999ff;

class Frostbolt extends Spell {
    public type: string;
    public duration: number;
    public value: FrostboltValue;
    public timer!: Phaser.Time.TimerEvent;
    private slowTintTimers = new Map<Enemy, Set<Phaser.Time.TimerEvent>>();

    constructor(config: SpellOptions) {
        const defaults = {
            name: "frostbolt",
            ...spellDefDefaults("Frostbolt"),
            type: "magic",
            duration: SPELL_VALUES.Frostbolt.duration,
            projectile: { key: "frostbolt-effect", frame: 0, speed: 400 },
            value: SPELL_VALUES.Frostbolt.modifiers,
        };

        super({ ...defaults, ...config });
        this.type = "magic";
        this.duration = SPELL_VALUES.Frostbolt.duration;
        this.value = SPELL_VALUES.Frostbolt.modifiers;
        this.applyLevel();
    }

    applyLevel(): void {
        this.duration = playerEffectDuration(
            this.spellType,
            SPELL_VALUES.Frostbolt.duration,
            this.level
        );
    }

    // The slow this cast applies, read live so a passive swapped mid-run applies
    // on the next hit: the level curve, the effect-duration bonus and the frost
    // school's slow bonuses (Deep Chill), through the shared slow seam. Boss
    // resistance shortens it on apply (cc-tagged effect, applyCC).
    slow(): { durationSec: number; stats: FrostboltValue } {
        const bonuses = {
            ...playerEffectBonuses(),
            ...playerSchoolBonuses(SPELL_DEFS.Frostbolt.school),
        };
        const durationSec = scaledDuration(
            this.spellType,
            SPELL_VALUES.Frostbolt.duration,
            this.level,
            slowDurationPct(bonuses)
        );
        const strength = slowStrengthMultiplier(bonuses);
        const { speed } = this.value;
        return {
            durationSec,
            stats: strength === 1 ? this.value : { speed: (bs: number) => speed(bs) * strength },
        };
    }

    // Glacial Spike: the bolt pierces, read live at each cast. Every enemy in
    // its path takes the full effect (damage with its own crit roll, the slow).
    protected projectilePierce():
        | { targets(): readonly PierceTarget[]; throughPx: number }
        | undefined {
        const params = this.augmentParams("glacialSpike");
        if (!params) return undefined;
        return {
            targets: () =>
                ((this.scene as GameSceneLike).enemies.getChildren() as Enemy[]).filter(
                    (enemy) => enemy.alive && enemy.active
                ),
            throughPx: params.throughPx,
        };
    }

    effect(target: Enemy): void {
        // Rolled against the target before this hit's slow lands (Brittle).
        const value = this.setValue(SPELL_VALUES.Frostbolt.damage, target);
        target.hit({
            power: value.amount,
            type: this.type,
            crit: value.crit,
            source: spellSource(this.spellType),
        });

        // Frozen Solid, read live: a hit on an already-slowed enemy freezes it
        // and consumes the slow instead of refreshing it.
        const frozenSolid = this.augmentParams("frozenSolid");
        if (frozenSolid && target.effects.hasCC("slow")) {
            this.freeze(target, frozenSolid.freezeSec);
            return;
        }

        const slow = this.slow();
        target.effects.apply({
            id: "frostbolt",
            source: this,
            durationMs: slow.durationSec * 1000,
            stats: slow.stats,
            onConsumed: () => this.onSlowConsumed(target),
        });
        target.monster.setTint(FROSTBOLT_TINT);

        const timers = this.slowTintTimers.get(target) ?? new Set<Phaser.Time.TimerEvent>();
        const timer = this.scene.time.addEvent({
            delay: applyCC(target, slow.durationSec) * 1000 + 1, // After the bane expires
            callback: () => {
                timers.delete(timer);
                if (!timers.size) this.slowTintTimers.delete(target);
                this.clearEffect(target);
            },
        });
        timers.add(timer);
        this.slowTintTimers.set(target, timers);
        this.timer = timer;
    }

    // Consumes every slow on `target` through the consume path, so each slow's
    // onConsumed clears its tint timer (a freeze can't be chained) and freezes
    // it through the shared frozen effect; boss resistance applies to its
    // duration like any cc-tagged effect.
    private freeze(target: Enemy, freezeSec: number): void {
        target.effects.consume({ where: (def) => def.cc === "slow" });
        target.effects.apply({ id: "frozen", source: this, durationMs: freezeSec * 1000 });
        target.monster.setTint(FROSTBOLT_TINT);
        const timers = this.slowTintTimers.get(target) ?? new Set<Phaser.Time.TimerEvent>();
        const timer = this.scene.time.addEvent({
            delay: applyCC(target, freezeSec) * 1000 + 1, // After the freeze expires
            callback: () => {
                timers.delete(timer);
                if (!timers.size) this.slowTintTimers.delete(target);
                if (target.alive && !target.effects.has("frozen", this)) this.clearEffect(target);
            },
        });
        timers.add(timer);
        this.slowTintTimers.set(target, timers);
    }

    onSlowConsumed(target: Enemy): void {
        const timers = this.slowTintTimers.get(target);
        if (!timers) return;
        timers.forEach((timer) => timer.remove());
        this.slowTintTimers.delete(target);
        if (!target.alive) return;
        const sprite = target.monster;
        // Another effect may have replaced the tint since this slow landed.
        if (
            sprite.tintTopLeft === FROSTBOLT_TINT &&
            sprite.tintTopRight === FROSTBOLT_TINT &&
            sprite.tintBottomLeft === FROSTBOLT_TINT &&
            sprite.tintBottomRight === FROSTBOLT_TINT
        )
            sprite.clearTint();
    }

    cleanup(): void {
        this.slowTintTimers.forEach((timers) => timers.forEach((timer) => timer.remove()));
        this.slowTintTimers.clear();
        super.cleanup();
    }

    // Clears the slow tint of `target` (the one whose slow expired; a pierced
    // bolt slows several) once no frostbolt slow is left on it.
    clearEffect(target: unknown = this.target): void {
        if (target && typeof target === "object" && "effects" in target && "monster" in target) {
            if (!(target as Enemy).effects.has("frostbolt")) (target as Enemy).monster.clearTint();
        }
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

export default Frostbolt;
