import { BATTLESTOMP_RADIUS, SPELL_VALUES } from "@/lib/spellValues";
import { Geom } from "phaser";
import Spell from "./Spell";
import { playSfx } from "@services/sfx";
import targetVector from "@helpers/targetVector";
import { spellDefDefaults } from "@/types/game";
import type { SpellOptions } from "@/types/game";
import type Enemy from "@entities/Enemy/Enemy";
import type { EffectValue } from "@entities/UI/StatusEffects";
import type { GameSceneLike } from "@/types/scene";
import { spellSource } from "@entities/Enemy/events";
import { stompRadius, stompTargetCap } from "@/lib/augments";
import { playerAugments } from "@helpers/playerAugments";
import { playerEffectDuration } from "@helpers/playerEffectBonuses";

const STOMP_PIXEL = "battlestomp-pixel";
const STOMP_PIXEL_SIZE = 4;
const STOMP_RINGS = [0.35, 0.65, 1];
const STOMP_RING_PIXELS = 48;
const STOMP_LIFESPAN = { min: 450, max: 750 };
const STOMP_FEET_OFFSET = 12;
const STOMP_COLOURS = [0xffffff, 0xe8d8a8, 0xc8a870];

class BattleStomp extends Spell {
    public type: string;
    public range: number;
    public cap: number;
    public duration: number;
    public value: Record<string, EffectValue> = {};
    public emitters: Phaser.GameObjects.Particles.ParticleEmitter[] = [];
    public vfxTimers: Phaser.Time.TimerEvent[] = [];
    // Aftershock's pending second stomps, one timer per cast; removed in cleanup().
    private aftershockTimers: Phaser.Time.TimerEvent[] = [];

    constructor(config: SpellOptions) {
        const defaults = {
            name: "battlestomp",
            ...spellDefDefaults("BattleStomp"),
            type: "physical",
            range: BATTLESTOMP_RADIUS,
            cap: SPELL_VALUES.BattleStomp.cap,
            duration: SPELL_VALUES.BattleStomp.duration,
        };

        super({ ...defaults, ...config });

        this.hasAnimation = true;
        this.type = "physical";
        this.range = BATTLESTOMP_RADIUS;
        this.cap = SPELL_VALUES.BattleStomp.cap;
        this.duration = SPELL_VALUES.BattleStomp.duration;
        this.applyLevel();
    }

    applyLevel(): void {
        this.duration = playerEffectDuration(
            this.spellType,
            SPELL_VALUES.BattleStomp.duration,
            this.level
        );
    }

    // Fault Line (read live): the stomp's radius and pack cap on this cast.
    stompRadius(): number {
        return stompRadius(playerAugments(), this.range);
    }

    stompCap(): number {
        return stompTargetCap(playerAugments(), this.cap);
    }

    effect(): void {
        this.stomp(1);
        // Aftershock (legendary augment, read live at cast): a second stomp
        // `delaySec` later at `damagePct` % damage that stuns again (boss CC
        // resistance applies through the effect). Same radius/cap as the first
        // (so Fault Line widens both). It is a hit, not a cast: no cost,
        // cooldown or "spell:cast".
        const aftershock = this.augmentParams("aftershock");
        if (!aftershock) return;
        const timer = this.scene.time.delayedCall(aftershock.delaySec * 1000, () => {
            this.aftershockTimers = this.aftershockTimers.filter((t) => t !== timer);
            if (!this.player.alive) return;
            this.stomp(aftershock.damagePct / 100);
            if (this.hasAnimation) this.startAnimation();
        });
        this.aftershockTimers.push(timer);
    }

    // One stomp: hits and stuns every enemy in range now (one crit roll).
    private stomp(damageScale: number): void {
        const range = this.stompRadius();
        const enemiesInRange = (
            (this.scene as GameSceneLike).enemies.getChildren() as Enemy[]
        ).filter((enemy: Enemy) => {
            enemy.vector = targetVector(this.player, enemy);
            return !!enemy.vector?.range && enemy.vector.range < range;
        });

        // Same pack cap as Whirlwind (duplicated; see the TODO there).
        const mod = this.powerCap(enemiesInRange);
        const value = this.setValue(SPELL_VALUES.BattleStomp.damage);

        enemiesInRange.forEach((enemy: Enemy) => {
            if (!enemy?.health) return;
            enemy.hit({
                power: value.amount * mod * damageScale,
                type: this.type,
                crit: value.crit,
                source: spellSource(this.spellType),
            });
            enemy.effects.apply({
                id: "battle-stomp",
                source: this,
                durationMs: this.duration * 1000,
            });
        });
    }

    powerCap(enemies: Enemy[]): number {
        const cap = this.stompCap();
        return cap / Math.max(cap, enemies.length);
    }

    // No spritesheet: the shockwave is built from particles in startAnimation().
    setAnimation(): void {}

    // Shockwave VFX: concentric rings of pixels (outer = spell range) appear on impact, pops
    // upwards and fades to nothing.
    startAnimation(): void {
        this.clearVfx();
        if (!this.scene.textures.exists(STOMP_PIXEL)) {
            const g = this.scene.make.graphics({}, false);
            g.fillStyle(0xffffff).fillRect(0, 0, STOMP_PIXEL_SIZE, STOMP_PIXEL_SIZE);
            g.generateTexture(STOMP_PIXEL, STOMP_PIXEL_SIZE, STOMP_PIXEL_SIZE);
            g.destroy();
        }

        const x = this.player.x;
        const y = this.player.y + STOMP_FEET_OFFSET;
        playSfx("explosion");
        STOMP_RINGS.forEach((ratio) => this.burst(x, y, ratio));
        this.vfxTimers.push(
            this.scene.time.delayedCall(STOMP_LIFESPAN.max, this.clearVfx, [], this)
        );
    }

    burst(x: number, y: number, ratio: number): void {
        const radius = this.stompRadius() * ratio;
        const emitter = this.scene.add.particles(x, y, STOMP_PIXEL, {
            emitting: false,
            lifespan: STOMP_LIFESPAN,
            speedX: { min: -8, max: 8 },
            // Fast upward pop that decelerates: the impact.
            speedY: { min: -110, max: -50 },
            gravityY: 90,
            alpha: { start: 1, end: 0 },
            scale: { start: 1.5, end: 0.5 },
            tint: STOMP_COLOURS,
            emitZone: {
                type: "edge",
                // Circle matches targetVector's circular range check.
                source: new Geom.Circle(0, 0, radius),
                quantity: STOMP_RING_PIXELS,
            },
        });
        emitter.setDepth(y);
        emitter.explode(STOMP_RING_PIXELS);
        this.emitters.push(emitter);
    }

    clearVfx(): void {
        this.vfxTimers.forEach((timer) => timer.remove());
        this.vfxTimers = [];
        this.emitters.forEach((emitter) => emitter.destroy());
        this.emitters = [];
    }

    cleanup(): void {
        for (const timer of this.aftershockTimers.splice(0)) timer.remove();
        this.clearVfx();
        super.cleanup();
    }

    animationUpdate(): void {
        this.x = this.player.x;
        this.y = this.player.y;
    }
}

export default BattleStomp;
