import { SPELL_VALUES } from "@/lib/spellValues";
import { Math as PhaserMath } from "phaser";
import Spell from "./Spell";
import { spellDefDefaults } from "@/types/game";
import type { SpellOptions, TargetType } from "@/types/game";
import type Enemy from "@entities/Enemy/Enemy";
import type { EffectValue } from "@entities/UI/StatusEffects";
import type { GameSceneLike } from "@/types/scene";
import type { Rect } from "@helpers/walkability";
import { spellSource } from "@entities/Enemy/events";
import { ENEMY_KILLED, type DeathContext } from "@entities/Enemy/death";
import { playerEffectDuration } from "@helpers/playerEffectBonuses";

// Dash speed in px/s (player walk speed is ~100).
export const CHARGE_SPEED = 600;
// Must be further than this to charge (outside melee range).
export const CHARGE_MIN_RANGE = 80;
// Stop this far short of the target's centre so bodies don't overlap.
export const CHARGE_STOP_DISTANCE = 30;

class Charge extends Spell {
    // Moves the player: blocked while rooted (#639).
    public readonly movesCaster = true;
    public type: string;
    // The stun's duration (root + no attacks; also breaks enemy casts).
    public duration: number;
    public value: Record<string, EffectValue> = {};
    // Read by the CastingController: targets closer than this prime instead.
    public minCastRange = CHARGE_MIN_RANGE;
    public dashTween?: Phaser.Tweens.Tween;
    // Momentum: scene time (ms) until which a player kill resets the cooldown;
    // 0 when no charge armed it.
    private momentumUntil = 0;

    constructor(config: SpellOptions) {
        const defaults = {
            name: "charge",
            ...spellDefDefaults("Charge"),
            type: "physical",
            duration: SPELL_VALUES.Charge.duration,
        };

        super({ ...defaults, ...config });

        this.hasAnimation = false;
        this.type = "physical";
        this.duration = SPELL_VALUES.Charge.duration;
        this.minCastRange = CHARGE_MIN_RANGE;
        this.applyLevel();
        this.scene.events.on(ENEMY_KILLED, this.onEnemyKilled, this);
    }

    applyLevel(): void {
        this.duration = playerEffectDuration(
            this.spellType,
            SPELL_VALUES.Charge.duration,
            this.level
        );
    }

    // Min-range gate: too close casts nothing and costs nothing.
    castSpell(target?: TargetType): void {
        const enemy = target as Enemy | undefined;
        if (!enemy?.alive) return;
        if (this.distanceTo(enemy) < CHARGE_MIN_RANGE) return;
        super.castSpell(target);
    }

    distanceTo(target: { x: number; y: number }): number {
        return PhaserMath.Distance.Between(this.player.x, this.player.y, target.x, target.y);
    }

    private terrainBody(): Rect {
        const body = this.player.body;
        body.updateFromGameObject();
        return {
            x: body.x - this.player.x,
            y: body.y - this.player.y,
            width: body.width,
            height: body.height,
        };
    }

    canAutoSelect(target: { x: number; y: number }): boolean {
        const navigation = (this.scene as GameSceneLike).navigation;
        return !navigation || navigation.firstHit(this.player, target, this.terrainBody()) === 1;
    }

    effect(target: TargetType | undefined): void {
        const enemy = target as Enemy;
        this.stopDash();
        this.armMomentum();

        const startX = this.player.x;
        const startY = this.player.y;
        const duration = (this.distanceTo(enemy) / CHARGE_SPEED) * 1000;
        const navigation = (this.scene as GameSceneLike).navigation;
        const body = navigation ? this.terrainBody() : undefined;

        this.player.dashing = true;
        this.player.body.setVelocity(0);
        this.player.destination = { x: enemy.x, y: enemy.y };
        this.player.walk();

        this.dashTween = this.scene.tweens.addCounter({
            from: 0,
            to: 1,
            duration,
            onUpdate: (tween: Phaser.Tweens.Tween) => {
                if (this.dashTween !== tween) return;
                if (!enemy.alive) {
                    this.stopDash();
                    return;
                }
                // Track the live target, stopping just short of it.
                const t = tween.getValue() ?? 0;
                const dx = enemy.x - startX;
                const dy = enemy.y - startY;
                const len = Math.hypot(dx, dy) || 1;
                const reach = Math.max(0, len - CHARGE_STOP_DISTANCE) / len;
                const next = { x: startX + dx * reach * t, y: startY + dy * reach * t };
                const from = { x: this.player.x, y: this.player.y };
                const hit = navigation && body ? navigation.firstHit(from, next, body) : 1;
                // Sweep every step so even a long frame cannot tunnel through terrain.
                const distance = Math.hypot(next.x - from.x, next.y - from.y) || 1;
                const fraction = hit < 1 ? Math.max(0, hit - 0.001 / distance) : 1;
                this.player.setPosition(
                    from.x + (next.x - from.x) * fraction,
                    from.y + (next.y - from.y) * fraction
                );
                if (hit < 1) {
                    // The chase may reuse a MovementPath with a cached body offset.
                    this.player.body.updateFromGameObject();
                    this.stopDash();
                    this.player.goToRange();
                }
            },
            onComplete: (tween: Phaser.Tweens.Tween) => {
                if (this.dashTween === tween) this.impact(enemy);
            },
        });
    }

    // Momentum: a charge opens a kill window, read live from the augment so a
    // swap applies on the next cast. Timed on scene.time.
    private armMomentum(): void {
        const momentum = this.augmentParams("momentum");
        this.momentumUntil = momentum ? this.scene.time.now + momentum.killWindowSec * 1000 : 0;
    }

    onEnemyKilled(context: DeathContext): void {
        if (context.killer !== "player" || !this.momentumUntil) return;
        if (!this.hasAugment("momentum") || this.scene.time.now > this.momentumUntil) return;
        this.momentumUntil = 0;
        this.resetCooldown();
    }

    impact(enemy: Enemy): void {
        this.stopDash();
        if (!enemy.alive) return;
        const value = this.setValue(SPELL_VALUES.Charge.damage);
        enemy.hit({
            power: value.amount,
            type: this.type,
            crit: value.crit,
            source: spellSource(this.spellType),
        });
        // Stun: Enemy.update roots it while stunned; the effect expires on its own.
        if (enemy.alive)
            enemy.effects.apply({ id: "charge", source: this, durationMs: this.duration * 1000 });
    }

    // Idempotent: ends the dash and hands movement back to the player.
    stopDash(): void {
        if (this.dashTween) {
            this.dashTween.remove();
            this.dashTween = undefined;
        }
        if (this.player?.dashing) {
            this.player.dashing = false;
            this.player.idle();
        }
    }

    cleanup(): void {
        if (!this.scene) return;
        this.scene.events.off(ENEMY_KILLED, this.onEnemyKilled, this);
        this.stopDash();
        super.cleanup();
    }

    // No spritesheet: the dash itself is the visual.
    setAnimation(): void {}
    animationUpdate(): void {}
}

export default Charge;
