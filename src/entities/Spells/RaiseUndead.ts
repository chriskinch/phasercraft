import Spell from "./Spell";
import { levelFactor } from "@/lib/levelScaling";
import { SPELL_VALUES } from "@/lib/spellValues";
import { spellDefDefaults } from "@/types/game";
import type { MinionSummon } from "@entities/Minion/Allies";
import Corpses from "@entities/Enemy/Corpses";
import type { Corpse } from "@entities/Enemy/Corpses";
import type { DeathContext } from "@entities/Enemy/death";
import type { PlayerStats, SpellOptions, TargetType } from "@/types/game";
import type { GameSceneLike } from "@/types/scene";

// Undead tint over the source creature's own sprite.
export const UNDEAD_TINT = 0x9fb6a0;
export const UNDEAD_TAG = "undead";

/**
 * The minion a corpse becomes (#82): the dead enemy's sprite and size, `share`
 * of its attack power and health, its own reach, attack interval and combat
 * type, and a speed never above the player's. Healers fight as melee.
 */
export function undeadDefinition(
    context: DeathContext,
    player: PlayerStats,
    share: number
): MinionSummon {
    const { stats } = context;
    return {
        source: "RaiseUndead",
        key: context.key,
        cap: SPELL_VALUES.RaiseUndead.cap,
        duration: SPELL_VALUES.RaiseUndead.duration,
        mode: "aggressive",
        tags: [UNDEAD_TAG],
        combat_type: context.combat_type === "ranged" ? "ranged" : "melee",
        projectile: { key: "enemy-bolt", frame: 0, speed: 400 },
        sprite_scale: context.sprite_scale,
        stats: {
            attack_power: stats.damage * share,
            health_max: stats.health_max * share,
            health_regen_rate: stats.health_regen_rate,
            health_regen_value: (stats.health_regen_value ?? 0) * share,
            attack_speed: stats.attack_speed,
            speed: Math.min(stats.speed, player.speed ?? stats.speed),
            range: stats.range,
        },
    };
}

/**
 * Raise Undead (#82): reanimates the nearest corpse in range as a temporary
 * allied minion. Any corpse will do whoever killed it, except a boss's; minions
 * never leave a corpse, so a raised minion cannot be raised again. A cast with
 * no corpse in range never fires, so costs no mana and starts no cooldown.
 */
class RaiseUndead extends Spell {
    public statShare = 0;

    constructor(config: SpellOptions) {
        super({ name: "raise-undead", ...spellDefDefaults("RaiseUndead"), ...config });
        this.hasAnimation = false;
        this.applyLevel();
    }

    applyLevel(): void {
        this.statShare =
            SPELL_VALUES.RaiseUndead.statShare *
            levelFactor(this.spellType, "stat_share", this.level);
    }

    canTargetCorpse(corpse: Corpse): boolean {
        return !corpse.context.boss;
    }

    effect(target?: TargetType): void {
        const scene = this.scene as GameSceneLike;
        const corpse = target as Corpse | null | undefined;
        if (!corpse?.context || corpse.context.boss) return;
        const registry = Corpses.peek(scene);
        const context = registry?.consume(corpse);
        if (!context) return;
        const minion = scene.allies?.summon(
            undeadDefinition(context, this.player.stats, this.statShare),
            { x: context.x, y: context.y }
        );
        minion?.monster.setTint(UNDEAD_TINT);
    }
}

export default RaiseUndead;
