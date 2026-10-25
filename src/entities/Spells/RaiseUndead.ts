import { Scenes } from "phaser";
import Spell from "./Spell";
import enemyTypes from "@config/enemies.json";
import { spriteScale } from "@config/creatureSize";
import { levelFactor } from "@/lib/levelScaling";
import { SPELL_VALUES } from "@/lib/spellValues";
import { spellDefDefaults } from "@/types/game";
import type Minion from "@entities/Minion/Minion";
import type { MinionSummon } from "@entities/Minion/Allies";
import { HEAL_FRACTION } from "@entities/Enemy/Healer";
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

    // Healer minions waiting for the player's next hit: the hit listener and
    // the one-tick heal timer, both released in cleanup().
    private pendingHeals?: Set<{ onHit: () => void; timer?: Phaser.Time.TimerEvent }>;

    /**
     * A raised healer casts one heal on the player (the enemy healer's
     * HEAL_FRACTION of max health, scaled by statShare): now if the player is
     * damaged, else right after the player's next hit. Then it just fights.
     */
    private healOnce(minion: Minion): void {
        const { health } = this.player as unknown as {
            health: {
                getValue(): number;
                stats: { max: number };
                adjustValue(amount: number, type: string, crit: boolean): void;
            };
        };
        const heal = () => {
            // player:hit fires before the damage lands, so the tick-later heal
            // can run after a lethal hit: a dead player's Health is destroyed.
            if (!minion.alive || !this.player.alive) return;
            const amount = Math.min(
                Math.ceil(health.stats.max * HEAL_FRACTION * this.statShare),
                health.stats.max - health.getValue()
            );
            if (amount > 0) health.adjustValue(amount, "heal", false);
        };
        if (health.getValue() < health.stats.max) return heal();
        const events = this.scene.events;
        const pending: { onHit: () => void; timer?: Phaser.Time.TimerEvent } = {
            onHit: () => {
                events.off("player:hit", pending.onHit);
                // player:hit fires before the damage lands: heal a tick later.
                pending.timer = this.scene.time.delayedCall(0, () => {
                    this.pendingHeals?.delete(pending);
                    heal();
                });
            },
        };
        (this.pendingHeals ??= new Set()).add(pending);
        events.on("player:hit", pending.onHit);
    }

    cleanup(): void {
        this.scene?.events.off(Scenes.Events.UPDATE, this.syncAvailability, this);
        this.pendingHeals?.forEach((pending) => {
            pending.timer?.remove();
            this.scene?.events.off("player:hit", pending.onHit);
        });
        this.pendingHeals?.clear();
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
        if (minion && context.combat_type === "healer") this.healOnce(minion);
    }
}

export default RaiseUndead;
