import { levelFactor } from "@/lib/levelScaling";
import { SPELL_VALUES } from "@/lib/spellValues";
import { spellDefDefaults } from "@/types/game";
import type { SpellOptions, TargetType } from "@/types/game";
import type Enemy from "@entities/Enemy/Enemy";
import type { GameSceneLike } from "@/types/scene";
import { playSfx } from "@services/sfx";
import Spell from "./Spell";
import { spellSource } from "@entities/Enemy/events";
import { playerEffectDuration } from "@helpers/playerEffectBonuses";
import { ENEMY_DOT_DEFS } from "@entities/UI/baneDefs";

const WARN_COLOUR = 0xff7a1a;
const BURST_COLOUR = 0xff4a0f;
const CORE_COLOUR = 0xffd27a;
const DEPTH = 990;
// Perspective squash, matching the target reticle and enemy selection ring.
const SQUASH = 0.5;
const PULSE_MS = 250;
const BURST_MS = 500;
const SPIKES = 9;

// One telegraphed burst waiting to land.
interface Pending {
    timer: Phaser.Time.TimerEvent;
    ring: Phaser.GameObjects.Graphics;
    pulse: Phaser.Tweens.Tween;
}

/**
 * Ground burst: a ring marks the point for `telegraph` seconds, then every enemy
 * still inside it takes one hit (pack-capped, +25% against controlled enemies)
 * and survivors receive a minor burn through the shared DoT system.
 * Enemies are checked when it lands, so they can walk out.
 */
class Eruption extends Spell {
    public type = "magic";
    public burnPerTick = SPELL_VALUES.Eruption.burn;
    public burnDuration: number = SPELL_VALUES.Eruption.burnDuration;
    public radius: number = SPELL_VALUES.Eruption.radius;
    public cap: number = SPELL_VALUES.Eruption.cap;
    public pending: Pending[] = [];
    public burstVfx: Phaser.GameObjects.Graphics[] = [];
    public burstTweens: Phaser.Tweens.Tween[] = [];

    constructor(config: SpellOptions) {
        super({
            name: "eruption",
            ...spellDefDefaults("Eruption"),
            aoeRadius: SPELL_VALUES.Eruption.radius,
            ...config,
        });
        this.hasAnimation = false;
        this.applyLevel();
    }

    applyLevel(): void {
        this.burnPerTick =
            SPELL_VALUES.Eruption.burn * levelFactor(this.spellType, "burnPerTick", this.level);
        // A DoT: the effect-duration bonus keeps whole burn ticks (no level curve).
        this.burnDuration = playerEffectDuration(
            this.spellType,
            SPELL_VALUES.Eruption.burnDuration,
            this.level,
            ENEMY_DOT_DEFS.burn.tick.intervalMs / 1000,
            "burnDuration"
        );
    }

    effect(target: TargetType | undefined): void {
        const point = target && "x" in target && "y" in target ? target : undefined;
        if (!point) return;
        const x = point.x as number;
        const y = point.y as number;

        const ring = this.scene.add.graphics({ x, y }).setDepth(DEPTH);
        ring.scaleY = SQUASH;
        ring.lineStyle(3, WARN_COLOUR, 1);
        ring.strokeCircle(0, 0, this.radius);
        ring.fillStyle(WARN_COLOUR, 0.18);
        ring.fillCircle(0, 0, this.radius);
        const pulse = this.scene.tweens.add({
            targets: ring,
            alpha: 0.45,
            duration: PULSE_MS,
            yoyo: true,
            repeat: -1,
        });
        const entry: Pending = {
            ring,
            pulse,
            // scene.time: pauses with the game, unlike a raw setTimeout.
            timer: this.scene.time.delayedCall(SPELL_VALUES.Eruption.telegraph * 1000, () =>
                this.erupt(entry, x, y)
            ),
        };
        this.pending.push(entry);
    }

    // Agent choice (#714): "controlled" = rooted, stunned or frozen. Frozen is
    // also a stun state; it is listed so the reaction survives that changing.
    private isControlled(enemy: Enemy): boolean {
        return enemy.isRooted() || enemy.isStunned() || enemy.isFrozen();
    }

    private erupt(entry: Pending, x: number, y: number): void {
        this.releasePending(entry);
        this.showBurst(x, y);

        const inside = ((this.scene as GameSceneLike).enemies.getChildren() as Enemy[]).filter(
            (enemy) =>
                enemy.alive && enemy.active && Math.hypot(enemy.x - x, enemy.y - y) <= this.radius
        );
        if (!inside.length) return;

        // Same pack cap as Whirlwind / BattleStomp: shrinks the hit above `cap` targets.
        const cap = this.cap / Math.max(this.cap, inside.length);
        // One roll for the whole burst, as the other area spells do.
        const value = this.setValue(SPELL_VALUES.Eruption.damage);
        for (const enemy of inside) {
            // Applied once however many control states the enemy is in.
            const bonus = this.isControlled(enemy) ? SPELL_VALUES.Eruption.controlledMultiplier : 1;
            enemy.hit({
                power: value.amount * cap * bonus,
                type: this.type,
                crit: value.crit,
                source: spellSource(this.spellType),
            });
            if (enemy.alive)
                enemy.banes.applyDot({
                    kind: "burn",
                    source: "player",
                    damage: this.burnPerTick,
                    durationMs: this.burnDuration * 1000,
                });
        }
    }

    private releasePending(entry: Pending): void {
        entry.timer.remove();
        entry.pulse.remove();
        entry.ring.destroy();
        this.pending = this.pending.filter((p) => p !== entry);
    }

    // Molten spikes thrown up around the rim and a bright core, fading out.
    private showBurst(x: number, y: number): void {
        playSfx("explosion");
        const burst = this.scene.add.graphics({ x, y }).setDepth(DEPTH);
        burst.fillStyle(BURST_COLOUR, 0.55);
        burst.fillEllipse(0, 0, this.radius * 2, this.radius * 2 * SQUASH);
        burst.fillStyle(CORE_COLOUR, 0.8);
        burst.fillEllipse(0, 0, this.radius, this.radius * SQUASH);
        for (let i = 0; i < SPIKES; i++) {
            const angle = (i / SPIKES) * Math.PI * 2;
            const bx = Math.cos(angle) * this.radius * 0.8;
            const by = Math.sin(angle) * this.radius * 0.8 * SQUASH;
            burst.fillStyle(i % 2 ? BURST_COLOUR : CORE_COLOUR, 1);
            burst.fillTriangle(bx - 7, by, bx + 7, by, bx, by - 34 - (i % 3) * 8);
        }
        this.burstVfx.push(burst);
        const tween = this.scene.tweens.add({
            targets: burst,
            alpha: 0,
            y: y - 10,
            duration: BURST_MS,
            onComplete: () => {
                burst.destroy();
                this.burstVfx = this.burstVfx.filter((g) => g !== burst);
                this.burstTweens = this.burstTweens.filter((t) => t !== tween);
            },
        });
        this.burstTweens.push(tween);
    }

    // Spell calls these hooks inside super(), before subclass fields exist;
    // the VFX are drawn in effect()/showBurst(), so there is no spritesheet.
    setAnimation(): void {}
    startAnimation(): void {}
    animationUpdate(): void {}

    clearVfx(): void {
        [...this.pending].forEach((entry) => this.releasePending(entry));
        this.burstTweens.forEach((tween) => tween.remove());
        this.burstTweens = [];
        this.burstVfx.forEach((graphic) => graphic.destroy());
        this.burstVfx = [];
    }

    // Idempotent: runs on SHUTDOWN and on destroy.
    cleanup(): void {
        this.clearVfx();
        super.cleanup();
    }
}

export default Eruption;
