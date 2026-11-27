import Spell from "./Spell";
import { playSfx } from "@services/sfx";
import { SPELL_VALUES } from "@/lib/spellValues";
import { levelFactor } from "@/lib/levelScaling";
import { spellDefDefaults } from "@/types/game";
import { spellSource } from "@entities/Enemy/events";
import { ENEMY_KILLED } from "@entities/Enemy/death";
import type { DeathContext } from "@entities/Enemy/death";
import type { SpellOptions, TargetType } from "@/types/game";
import type Enemy from "@entities/Enemy/Enemy";
import type { GameSceneLike } from "@/types/scene";
import { playerEffectDuration } from "@helpers/playerEffectBonuses";

export const IMMOLATE_TINT = 0xff7a3a;

/**
 * Immolate: a small hit, then a strong burn (an enemy DoT, #702). If the target
 * dies while carrying Immolate's own burn, the burn jumps once to the nearest
 * enemy within range; the jumped burn does not jump again. Only the burn this
 * spell applied is tracked, so no other burn ever spreads.
 */
class Immolate extends Spell {
    public type = "magic";
    // Level-scaled in applyLevel(): burn seconds and damage per tick.
    public burnDuration: number = SPELL_VALUES.Immolate.duration;
    public burnPerTick: number = SPELL_VALUES.Immolate.burn;
    // Enemies carrying Immolate's own (jumpable) burn: uuid -> scene time it ends.
    private burning = new Map<string, number>();
    private tintTimers = new Map<Enemy, Phaser.Time.TimerEvent>();

    constructor(config: SpellOptions) {
        super({
            name: "immolate",
            ...spellDefDefaults("Immolate"),
            ...config,
        });
        this.applyLevel();
        this.scene.events.on(ENEMY_KILLED, this.onEnemyKilled, this);
    }

    applyLevel(): void {
        this.burnDuration = playerEffectDuration(
            this.spellType,
            SPELL_VALUES.Immolate.duration,
            this.level,
            SPELL_VALUES.Immolate.durationTick
        );
        this.burnPerTick =
            SPELL_VALUES.Immolate.burn * levelFactor(this.spellType, "burnPerTick", this.level);
    }

    effect(target: TargetType | undefined): void {
        const enemy = target as Enemy | undefined;
        if (!enemy?.alive) return;
        this.target = enemy;
        const value = this.setValue(SPELL_VALUES.Immolate.damage);
        // The normal enemy damage path, so hit hooks see it.
        enemy.hit({
            power: value.amount,
            type: this.type,
            crit: value.crit,
            source: spellSource(this.spellType),
        });
        // A hit that kills leaves nothing to burn.
        if (!enemy.alive) return;
        this.ignite(enemy, true);
    }

    // Applies the burn. Only `jumpable` burns are remembered, so a jumped one never jumps again.
    private ignite(enemy: Enemy, jumpable: boolean): void {
        const durationMs = this.burnDuration * 1000;
        this.pruneBurning();
        enemy.banes.applyDot({
            kind: "burn",
            source: "player",
            damage: this.burnPerTick,
            durationMs,
        });
        if (jumpable) this.burning.set(enemy.uuid, this.scene.time.now + durationMs);
        else this.burning.delete(enemy.uuid);
        this.tintBurning(enemy, durationMs);
    }

    private pruneBurning(): void {
        const now = this.scene.time.now;
        for (const [id, end] of this.burning) if (end < now) this.burning.delete(id);
    }

    private onEnemyKilled(context: DeathContext): void {
        const end = this.burning.get(context.id);
        if (end === undefined) return;
        this.burning.delete(context.id);
        // Still burning at death: the snapshot holds a player burn slot.
        const dot = context.dots.find((d) => d.kind === "burn" && d.source === "player");
        if (!dot || end < this.scene.time.now) return;
        const next = this.nearestEnemy(context);
        if (next) this.ignite(next, false);
    }

    private nearestEnemy(from: DeathContext): Enemy | undefined {
        let best: Enemy | undefined;
        let bestDistance = SPELL_VALUES.Immolate.jumpRange;
        const enemies = (this.scene as unknown as GameSceneLike).enemies.getChildren() as Enemy[];
        for (const enemy of enemies) {
            if (!enemy.alive || enemy.uuid === from.id) continue;
            const distance = Math.hypot(enemy.x - from.x, enemy.y - from.y);
            if (distance <= bestDistance) {
                best = enemy;
                bestDistance = distance;
            }
        }
        return best;
    }

    private tintBurning(enemy: Enemy, durationMs: number): void {
        enemy.monster?.setTint(IMMOLATE_TINT);
        this.tintTimers.get(enemy)?.remove();
        this.tintTimers.set(
            enemy,
            this.scene.time.addEvent({
                delay: durationMs + 1, // After the last tick
                callback: () => {
                    this.tintTimers.delete(enemy);
                    if (enemy.alive) enemy.monster?.clearTint();
                },
            })
        );
    }

    // Reuse the fireball art; no immolate-effect sheet exists.
    setAnimation(): void {
        this.scene.anims.create({
            key: "immolate-animation",
            frames: this.scene.anims.generateFrameNumbers("fireball-effect", {
                start: 0,
                end: 24,
            }),
            frameRate: 24,
            repeat: 0,
            showOnStart: true,
            hideOnComplete: true,
        });
        this.on("animationupdate", this.animationUpdate);
    }

    startAnimation(): void {
        this.animationUpdate();
        playSfx("explosion");
        super.startAnimation();
    }

    animationUpdate(): void {
        const centre = this.targetCentre();
        if (centre) {
            this.x = centre.x;
            this.y = centre.y;
        }
    }

    cleanup(): void {
        this.scene?.events.off(ENEMY_KILLED, this.onEnemyKilled, this);
        this.tintTimers.forEach((timer, enemy) => {
            timer.remove();
            // Still burning when the spell goes away: drop the orange tint.
            if (enemy.alive && enemy.active !== false) enemy.monster?.clearTint();
        });
        this.tintTimers.clear();
        this.burning.clear();
        super.cleanup();
    }
}

export default Immolate;
