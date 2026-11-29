import {
    SPELL_VALUES,
    snareTrapBleedDamage,
    snareTrapCount,
    snareTrapMultiplier,
} from "@/lib/spellValues";
import { GameObjects } from "phaser";
import store from "@store";
import { ENEMY_DOT_DEFS } from "@entities/UI/baneDefs";
import Spell from "./Spell";
import Trap from "../Weapons/Trap";
import { spellDefDefaults } from "@/types/game";
import { levelFactor } from "@/lib/levelScaling";
import type { SpellOptions, TargetType } from "@/types/game";
import type Enemy from "@entities/Enemy/Enemy";
import { rootEnemy } from "@entities/Enemy/roots";
import { spellSource } from "@entities/Enemy/events";
import { playerEffectDuration, playerRootDuration } from "@helpers/playerEffectBonuses";

export const SNARE_TRAP_DAMAGE = SPELL_VALUES.SnareTrap.damage;
// Horizontal gap (px) between the traps of one Caltrops cast.
export const TRAP_SPACING = 24;

class SnareTrap extends Spell {
    public type: string;
    public duration: number;
    public lifespan: number;
    public item!: Trap;
    // Every trap still waiting to spring, released by cleanup().
    private traps = new Set<Trap>();
    // Opening hit stays flat and cannot crit; the additional bleed scales with attack power.
    public trapDamage = SNARE_TRAP_DAMAGE;
    // L1 values; applyLevel() derives the scaled fields from them.
    private base!: { duration: number; lifespan: number };
    // The bleed's duration: whole bleed ticks with the effect-duration bonus.
    public bleedDurationMs = ENEMY_DOT_DEFS.bleed.durationMs;

    constructor(config: SpellOptions) {
        const defaults = {
            name: "snaretrap",
            ...spellDefDefaults("SnareTrap"),
            type: "bleed",
            duration: SPELL_VALUES.SnareTrap.duration,
            lifespan: SPELL_VALUES.SnareTrap.lifespan,
            aoeRadius: 20,
        };

        super({ ...defaults, ...config });
        this.type = "bleed";
        this.duration = SPELL_VALUES.SnareTrap.duration;
        this.lifespan = SPELL_VALUES.SnareTrap.lifespan;
        this.base = { duration: this.duration, lifespan: this.lifespan };
        this.applyLevel();
    }

    applyLevel(): void {
        // The root: the effect-duration bonus plus the earth school's root
        // bonus (Rootbound), re-derived live (watchEffectDurations).
        this.duration = playerRootDuration(this.spellType, this.base.duration, this.level);
        this.lifespan = this.base.lifespan * levelFactor(this.spellType, "lifespan", this.level);
        this.trapDamage = SNARE_TRAP_DAMAGE * levelFactor(this.spellType, "damage", this.level);
        const bleed = ENEMY_DOT_DEFS.bleed;
        this.bleedDurationMs = playerEffectDuration(
            this.spellType,
            bleed.durationMs,
            this.level,
            bleed.tick.intervalMs,
            "bleedDuration"
        );
    }

    // Override and remove the default spell animation functions.
    setAnimation(): void {}
    startAnimation(): void {}

    // `multiplier`: Caltrops' damage and bleed bonus, fixed when the trap was laid.
    triggerTrap(target: Enemy, multiplier = 1): void {
        // Shared enemy root (#698): owned by this spell, freed when it wears off
        // unless another source still holds the enemy.
        rootEnemy(target, this, this.duration);
        this.spreadRoot(target);
        // Using a flat value and false so trap cannot crit.
        target.hit({
            power: this.trapDamage * multiplier,
            type: this.type,
            crit: false,
            source: spellSource(this.spellType),
        });
        // Snapshot effective attack power when sprung. The enemy owns the DoT,
        // so it survives the consumed trap and ends on expiry/death/cleanup.
        // Damage per tick is the base budget's; a duration bonus adds ticks.
        const stats = this.player.banes.modify(store.getState().game.stats);
        const bleed = ENEMY_DOT_DEFS.bleed;
        target.banes.applyDot({
            kind: "bleed",
            source: "player",
            damage:
                (snareTrapBleedDamage(stats, this.level) * multiplier) /
                (bleed.durationMs / bleed.tick.intervalMs),
            durationMs: this.bleedDurationMs,
        });
    }

    // Barbed Net: the root spreads once, from the trapped enemy to every other
    // living enemy within `spreadRadius`, for the same duration. Each goes
    // through rootEnemy, so boss resistance (cc_duration_mult) still applies;
    // spread targets take no damage or bleed. Read live, at the spring.
    private spreadRoot(target: Enemy): void {
        const barbed = this.augmentParams("barbedNet");
        if (!barbed) return;
        const enemies = (this.scene as unknown as { enemies?: { getChildren(): unknown[] } })
            .enemies;
        for (const other of (enemies?.getChildren() ?? []) as Enemy[]) {
            if (other === target || !other.alive || !other.active) continue;
            if (Math.hypot(other.x - target.x, other.y - target.y) <= barbed.spreadRadius)
                rootEnemy(other, this, this.duration);
        }
    }

    // One cast lays every trap: Caltrops places extra ones side by side, each
    // with the augment's damage and bleed bonus (read once, at the cast).
    layTrap(point?: { x: number; y: number }): void {
        // The CastingController passes the committed placement point; fall
        // back to the pointer for safety.
        const { x, y } = point ?? this.scene.input.activePointer;
        const caltrops = this.augmentParams("caltrops");
        const count = snareTrapCount(caltrops);
        const multiplier = snareTrapMultiplier(caltrops);
        for (let i = 0; i < count; i++) {
            const trap = new Trap(
                this.scene,
                x + (i - (count - 1) / 2) * TRAP_SPACING,
                y,
                this.lifespan
            );
            this.item = trap;
            this.traps.add(trap);
            trap.once(GameObjects.Events.DESTROY, () => this.traps.delete(trap));
            trap.once("trap:collide", (target: Enemy) => this.triggerTrap(target, multiplier));
        }
    }

    cleanup(): void {
        // Destroying a trap releases its timer and colliders (Trap.cleanup).
        for (const trap of [...this.traps]) trap.destroy();
        this.traps.clear();
        super.cleanup();
    }

    // Invoked from two callers: castSpell passes the placement point (no
    // body, so a trap is laid) and `trap:collide` passes the colliding Enemy
    // (triggered). Kept base-compatible (`TargetType`); the body check
    // distinguishes them.
    effect(target?: TargetType): void {
        // Only trigger if the target have a body.
        // A placement point does not, so lay the trap rather than trigger it.
        target && "body" in target && target.body
            ? this.triggerTrap(target as Enemy)
            : this.layTrap(target as { x: number; y: number } | undefined);
    }
}

export default SnareTrap;
