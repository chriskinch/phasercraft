import { Scenes } from "phaser";
import Spell from "./Spell";
import enemyTypes from "@config/enemies.json";
import { spriteScale } from "@config/creatureSize";
import { levelFactor } from "@/lib/levelScaling";
import { SPELL_VALUES } from "@/lib/spellValues";
import { spellDefDefaults } from "@/types/game";
import type { MinionSummon } from "@entities/Minion/Allies";
import Corpses from "@entities/Enemy/Corpses";
import type { Corpse } from "@entities/Enemy/Corpses";
import type { DeathContext } from "@entities/Enemy/death";
import type {
    CombatType,
    EnemyConfig,
    EnemyType,
    PlayerStats,
    SpellOptions,
    TargetType,
} from "@/types/game";
import type { GameSceneLike } from "@/types/scene";

// Undead tint over the source creature's own sprite.
export const UNDEAD_TINT = 0x9fb6a0;
export const UNDEAD_TAG = "undead";

// Raised minions look and fight like one stock creature per kind of corpse
// (placeholder art until custom undead sprites): melee -> baby ghoul,
// ranged -> imp, healer -> egbert (fights as ranged).
export const UNDEAD_TEMPLATES = {
    melee: { id: "baby-ghoul", combat_type: "melee", attack: "baby-ghoul" },
    ranged: { id: "imp", combat_type: "ranged", attack: "imp" },
    healer: { id: "egbert", combat_type: "ranged", attack: "imp" },
} as const satisfies Record<
    CombatType,
    { id: EnemyType; combat_type: "melee" | "ranged"; attack: EnemyType }
>;

/**
 * The minion a corpse becomes (#82): the template creature for the corpse's
 * combat type (sprite, sprite scale, reach, projectile), with `share` of the
 * dead enemy's own attack power and health, its attack interval, and a speed
 * never above the player's.
 */
export function undeadDefinition(
    context: DeathContext,
    player: PlayerStats,
    share: number
): MinionSummon {
    const { stats } = context;
    const template = UNDEAD_TEMPLATES[context.combat_type] ?? UNDEAD_TEMPLATES.melee;
    const attack = enemyTypes[template.attack] as EnemyConfig;
    return {
        source: "RaiseUndead",
        key: template.id,
        cap: SPELL_VALUES.RaiseUndead.cap,
        duration: SPELL_VALUES.RaiseUndead.duration,
        mode: "aggressive",
        tags: [UNDEAD_TAG],
        combat_type: template.combat_type,
        projectile: { key: "enemy-bolt", frame: 0, speed: 400 },
        sprite_scale: spriteScale(template.id),
        stats: {
            attack_power: stats.damage * share,
            health_max: stats.health_max * share,
            health_regen_rate: stats.health_regen_rate,
            health_regen_value: (stats.health_regen_value ?? 0) * share,
            attack_speed: stats.attack_speed,
            speed: Math.min(stats.speed, player.speed ?? stats.speed),
            range: attack.range,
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
        // The slot greys out (like out of mana) while no raisable corpse is
        // in range; corpses and the player move, so re-check once a frame.
        this.scene.events.on(Scenes.Events.UPDATE, this.syncAvailability, this);
    }

    private hasRaisableCorpse(): boolean {
        const scene = this.scene as GameSceneLike | undefined;
        const registry = scene && Corpses.peek(scene);
        if (!registry) return false;
        return !!registry.nearest(this.player, this.castRange ?? Infinity, (corpse) =>
            this.canTargetCorpse(corpse)
        );
    }

    // Not castable (as when out of mana) until a raisable corpse is in range.
    checkReady(): boolean {
        return super.checkReady() && this.hasRaisableCorpse();
    }

    // Cheap: a handful of corpses at most. Only touches the button on a change.
    syncAvailability(): void {
        if (!this.watchingResource) return;
        if (this.checkReady() !== this.enabled) this.onResourceChangeHandler();
    }

    cleanup(): void {
        this.scene?.events.off(Scenes.Events.UPDATE, this.syncAvailability, this);
        super.cleanup();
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
