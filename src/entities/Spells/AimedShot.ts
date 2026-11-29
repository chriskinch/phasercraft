import { SPELL_VALUES, aimedShotFullHealthMultiplier, aimedShotWindUp } from "@/lib/spellValues";
import Spell from "./Spell";
import { spellDefDefaults } from "@/types/game";
import type { SpellOptions, TargetType } from "@/types/game";
import type Enemy from "@entities/Enemy/Enemy";
import { spellSource } from "@entities/Enemy/events";
import type { PierceTarget } from "@entities/Weapons/Projectile";
import type { GameSceneLike } from "@/types/scene";

// Ranger single-target nuke: long interruptible wind-up, then a homing
// arrow that deals heavy physical damage on impact. Numbers are proposals.
class AimedShot extends Spell {
    public type: string;

    constructor(config: SpellOptions) {
        const defaults = {
            name: "aimed-shot",
            ...spellDefDefaults("AimedShot"),
            type: "physical",
            // Wind-up: interruptible by moving, taking a hit, or casting
            // something else; the resource is only charged on completion.
            castTime: SPELL_VALUES.AimedShot.castTime,
            projectile: { key: "multishot-effect", frame: 0, speed: 600 },
        };

        super({ ...defaults, ...config });
        this.type = "physical";
        // No "aimed-shot-effect" spritesheet: playing the empty impact
        // animation on hit crashes, so the arrow itself is the only VFX.
        this.hasAnimation = false;
    }

    // Truestrike: the arrow pierces up to `extraPierce` more enemies, read
    // live at each cast. Each one takes the full hit with its own crit roll.
    protected projectilePierce():
        | { targets(): readonly PierceTarget[]; throughPx: number; maxExtra?: number }
        | undefined {
        const params = this.augmentParams("truestrike");
        if (!params) return undefined;
        return {
            targets: () =>
                ((this.scene as GameSceneLike).enemies.getChildren() as Enemy[]).filter(
                    (enemy) => enemy.alive && enemy.active
                ),
            throughPx: params.throughPx,
            maxExtra: params.extraPierce,
        };
    }

    // Hunter's Patience: the wind-up shortens, read live at each cast.
    windUpTime(): number {
        return aimedShotWindUp(this.augmentParams("huntersPatience"));
    }

    effect(target: TargetType): void {
        if (!target || !("health" in target)) return;
        const value = this.setValue(SPELL_VALUES.AimedShot.damage);
        // Hunter's Patience: +damage against an enemy still at full health.
        const { health } = target as Enemy;
        const fresh = health.getValue() >= health.stats.max;
        const bonus = fresh
            ? aimedShotFullHealthMultiplier(this.augmentParams("huntersPatience"))
            : 1;
        // targetKind "enemy": the target is always an Enemy.
        (target as Enemy).hit({
            power: value.amount * bonus,
            type: this.type,
            crit: value.crit,
            source: spellSource(this.spellType),
        });
    }
}

export default AimedShot;
