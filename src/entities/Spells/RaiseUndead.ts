import { Scenes } from "phaser";
import Spell from "./Spell";
import enemyTypes from "@config/enemies.json";
import { spriteScale } from "@config/creatureSize";
import { levelFactor } from "@/lib/levelScaling";
import { SPELL_VALUES, graveBurstDamage, raiseUndeadArmy } from "@/lib/spellValues";
import { spellDefDefaults } from "@/types/game";
import type Minion from "@entities/Minion/Minion";
import type { MinionSummon } from "@entities/Minion/Allies";
import { HEAL_FRACTION } from "@entities/Enemy/Healer";
import Corpses from "@entities/Enemy/Corpses";
import type { Corpse } from "@entities/Enemy/Corpses";
import type { DeathContext } from "@entities/Enemy/death";
import type { MinionEnd } from "@entities/Minion/Minion";
import type Enemy from "@entities/Enemy/Enemy";
import { spellSource } from "@entities/Enemy/events";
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
// Horizontal gap (px) between the minions one corpse raises (Legion), centred
// on the corpse; each then takes its own formation slot (Allies).
export const UNDEAD_SPAWN_SPACING = 32;
// Grave Burst's ring: a sickly green burst out to the radius.
export const GRAVE_BURST_COLOUR = 0x8fe36b;
export const GRAVE_BURST_MS = 400;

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
 * dead enemy's own attack power and health, its attack interval, and the
 * player's movement speed. Its cap and lifespan are the army's (Legion:
 * a bigger cap, a shorter lifespan; `raiseUndeadArmy`).
 */
export function undeadDefinition(
    context: DeathContext,
    player: PlayerStats,
    share: number,
    army: Pick<ReturnType<typeof raiseUndeadArmy>, "cap" | "duration"> = raiseUndeadArmy(null)
): MinionSummon {
    const { stats } = context;
    const template = UNDEAD_TEMPLATES[context.combat_type] ?? UNDEAD_TEMPLATES.melee;
    const attack = enemyTypes[template.attack] as EnemyConfig;
    return {
        source: "RaiseUndead",
        key: template.id,
        cap: army.cap,
        duration: army.duration,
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
            speed: player.speed ?? 60,
            range: attack.range,
        },
    };
}

/**
 * Raise Undead (#82): reanimates the nearest corpse in range as a temporary
 * allied minion. Any corpse will do whoever killed it, except a boss's; minions
 * never leave a corpse, so a raised minion cannot be raised again. A cast with
 * no corpse in range never fires, so costs no mana and starts no cooldown.
 * Legion (#963): the corpse raises `minionsPerCorpse` minions side by side,
 * under a bigger cap, each with a shorter lifespan (read live at each cast).
 * Grave Burst (#964): a minion whose lifespan ends explodes (read live at the
 * expiry).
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

    // Each raised minion's end listener (the expiry seam), released in cleanup().
    private endWatchers?: Map<Minion, (minion: Minion, end: MinionEnd) => void>;

    // Watches one raised minion until it goes: an expiry (lifespan over, not
    // killed or replaced) runs `onMinionExpired`. On the minion's own emitter,
    // so it also goes with the minion's destroy.
    private watchEnd(minion: Minion): void {
        const onEnd = (gone: Minion, end: MinionEnd) => {
            this.endWatchers?.delete(minion);
            if (end === "expired") this.onMinionExpired(gone);
        };
        (this.endWatchers ??= new Map()).set(minion, onEnd);
        minion.once("minion:dead", onEnd);
    }

    // Grave Burst's expanding rings while they play; destroyed in cleanup().
    private bursts?: Set<Phaser.GameObjects.Arc>;

    /**
     * The per-minion expiry seam: one of this spell's raised minions reached
     * the end of its lifespan (it is already not alive, at its last position).
     * Grave Burst: it explodes, dealing `damagePct` % of its max health to
     * every enemy within `radiusPx` of it (magic, no crit roll, credited to
     * Raise Undead). Nothing without the augment, or once the player is dead.
     */
    protected onMinionExpired(minion: Minion): void {
        const burst = this.augmentParams("graveBurst");
        if (!burst || !this.player.alive) return;
        const power = graveBurstDamage(minion.stats.health_max, burst);
        if (!(power > 0)) return;
        const { x, y } = minion;
        const scene = this.scene as GameSceneLike;
        // Snapshot first: a lethal hit removes the enemy from the live group.
        const inRange = (scene.enemies.getChildren() as Enemy[]).filter(
            (enemy) =>
                !!enemy?.health &&
                enemy.active &&
                Math.hypot(enemy.x - x, enemy.y - y) < burst.radiusPx
        );
        for (const enemy of inRange) {
            if (!enemy.active) continue;
            enemy.hit({ power, type: "magic", crit: false, source: spellSource(this.spellType) });
        }
        this.playBurst(x, y, burst.radiusPx);
    }

    // A green ring bursting from the minion out to the burst radius.
    private playBurst(x: number, y: number, radius: number): void {
        const ring = this.scene.add
            .circle(x, y, 4)
            .setStrokeStyle(3, GRAVE_BURST_COLOUR, 1)
            .setFillStyle(GRAVE_BURST_COLOUR, 0.3)
            .setDepth(y + 1);
        (this.bursts ??= new Set()).add(ring);
        this.scene.tweens.add({
            targets: ring,
            radius,
            alpha: 0,
            duration: GRAVE_BURST_MS,
            onComplete: () => this.removeBurst(ring),
        });
    }

    private removeBurst(ring: Phaser.GameObjects.Arc): void {
        this.bursts?.delete(ring);
        ring.destroy();
    }

    cleanup(): void {
        this.bursts?.forEach((ring) => {
            this.scene?.tweens.killTweensOf(ring);
            ring.destroy();
        });
        this.bursts?.clear();
        this.scene?.events.off(Scenes.Events.UPDATE, this.syncAvailability, this);
        this.endWatchers?.forEach((onEnd, minion) => minion.off("minion:dead", onEnd));
        this.endWatchers?.clear();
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
        const allies = scene.allies;
        if (!allies) return;
        const army = raiseUndeadArmy(this.augmentParams("legion"));
        const definition = undeadDefinition(context, this.player.stats, this.statShare, army);
        // At the cap each summon replaces the oldest live minion, never one of
        // this corpse's own (the cap is at least the minions per corpse).
        let healer = context.combat_type === "healer";
        for (let i = 0; i < army.perCorpse; i++) {
            const offset = (i - (army.perCorpse - 1) / 2) * UNDEAD_SPAWN_SPACING;
            const minion = allies.summon(definition, { x: context.x + offset, y: context.y });
            if (!minion) continue;
            minion.monster.setTint(UNDEAD_TINT);
            this.watchEnd(minion);
            // A healer corpse heals once, however many minions it raises.
            if (healer) this.healOnce(minion);
            healer = false;
        }
    }
}

export default RaiseUndead;
