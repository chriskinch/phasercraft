import { SPELL_VALUES } from "@/lib/spellValues";
import { Geom } from "phaser";
import Spell from "./Spell";
import { healFromSpell } from "./spellHealAugments";
import { spellDefDefaults } from "@/types/game";
import type { SpellOptions } from "@/types/game";
import type Enemy from "@entities/Enemy/Enemy";
import { releaseRoot, rootEnemy } from "@entities/Enemy/roots";
import { spellSource } from "@entities/Enemy/events";
import { effectStrengthMultiplier } from "@/lib/effectBonuses";
import { playerEffectBonuses } from "@helpers/playerEffectBonuses";

class SiphonSoul extends Spell {
    public type!: string;
    public duration!: number;
    public particleDuration: number;
    public power: number;
    public emitter: Phaser.GameObjects.Particles.ParticleEmitter | undefined;
    public gravityWell: Phaser.GameObjects.Particles.GravityWell | undefined;
    public durationAnimationTimer!: Phaser.Time.TimerEvent;
    public particleAnimationTimer!: Phaser.Time.TimerEvent;
    public debugGraphics!: Phaser.GameObjects.Graphics;
    public deathZone: Geom.Circle;
    private rootedTarget?: Enemy;
    private channelActive = false;
    private channelCost = 0;

    constructor(config: SpellOptions) {
        const defaults = {
            name: "siphonsoul",
            ...spellDefDefaults("SiphonSoul"),
            type: "magic",
            duration: SPELL_VALUES.SiphonSoul.duration,
            cooldownDelayAll: true,
            // The controller holds the casting state for the channel and
            // breaks it (via interruptChannel) on move/hit/new cast.
            channelDuration: SPELL_VALUES.SiphonSoul.duration,
        };

        super({ ...defaults, ...config });

        // This is what the spell scales from. Player stats always include
        // magic_power; the `?? 0` only satisfies the optional type.
        this.power = (this.player.stats.magic_power ?? 0) / 10;
        this.deathZone = new Geom.Circle(this.player.centre().x, this.player.centre().y, 20);
        this.particleDuration = this.duration + this.cooldown;
    }

    effect(target: Enemy): void {
        this.clearRoot();
        this.channelActive = true;
        this.channelCost = this.typedCost;
        // Root the target in place (shared enemy root, #698). Only enemy CC is
        // shortened; the channel, player lock and drain keep their full duration.
        rootEnemy(target, this, this.duration);
        this.rootedTarget = target;
        // Also root the player until spell is over or click to move; the
        // CastingController breaks the channel on a move tap and calls
        // interruptChannel, which unroots both.
        this.player.body.setMaxVelocity(0, 0);
        this.player.idle();

        this.target = target;
    }

    // Channel broken early (move command, taking a hit, or another cast).
    interruptChannel(): void {
        if (!this.channelActive) return;
        const refund =
            (this.target as Enemy).alive === false
                ? this.channelCost * (1 - this.durationAnimationTimer.getProgress())
                : 0;
        this.clearEffect();
        if (refund > 0) this.player.resource.adjustValue(refund);
    }

    setParticles(): void {
        if (!this.target) return;
        const value = this.setValue(SPELL_VALUES.SiphonSoul.damage);
        const target = this.target as Enemy;

        this.emitter = this.scene.add.particles(target.x, target.y, "siphon-soul", {
            frame: new Array(5).fill(null).map((a, i) => `health_glob_00${i}`),
            lifespan: this.particleDuration * 1000,
            speed: 15,
            frequency: SPELL_VALUES.SiphonSoul.interval * 1000,
            scale: 0.75,
            emitting: true,
            deathZone: [
                {
                    type: "onEnter",
                    source: this.deathZone,
                },
            ],
        });
        // A resisted root expires before the channel. Follow only the emission
        // point so new particles leave the moving target without shifting any
        // particles already travelling to the player.
        this.emitter.startFollow(target, -this.emitter.x, -this.emitter.y);

        // Particles drain into the player's body centre, not the sprite origin.
        const playerCentre = this.player.centre();
        const relativePlayerX = playerCentre.x - this.emitter.x;
        const relativePlayerY = playerCentre.y - this.emitter.y;
        this.gravityWell = this.emitter.createGravityWell({
            x: relativePlayerX,
            y: relativePlayerY,
            power: 1,
            epsilon: 50,
            gravity: 20,
        });

        this.scene.events.on("update", this.updateGravityWellPosition, this);

        this.emitter.onParticleEmit(() => {
            if ((this.target as Enemy).alive) {
                (this.target as Enemy).hit({
                    power: value.amount,
                    type: this.type,
                    crit: false,
                    source: spellSource(this.spellType),
                });
            }
        });

        this.emitter.onParticleDeath(() => {
            // The drain heals as the player's spell healing (healing done).
            const heal = value.amount * effectStrengthMultiplier("healing", playerEffectBonuses());
            this.healParticle(heal);
        });
    }

    // One returning particle's heal. Glutton (read live, so a mid-run swap applies
    // on the next particle): the overheal becomes a shield, topped up to
    // `shieldMaxHpPct` of max health. One conversion: any shield an earlier
    // overheal hook already made from this heal counts toward it.
    healParticle(heal: number): void {
        const glutton = this.augmentParams("glutton");
        const shieldBefore = glutton ? this.player.shieldValue() : 0;
        const overheal = healFromSpell(this, this.player, heal, false);
        if (glutton && overheal > 0) {
            const converted = this.player.shieldValue() - shieldBefore;
            this.player.topUpShield(glutton.shieldMaxHpPct, overheal - converted);
        }
    }

    updateGravityWellPosition(): void {
        if (this.emitter && this.gravityWell && this.player && this.target) {
            // Update gravity well position relative to emitter
            const playerCentre = this.player.centre();
            const newRelativeX = playerCentre.x - this.emitter.x;
            const newRelativeY = playerCentre.y - this.emitter.y;
            this.gravityWell.x = newRelativeX;
            this.gravityWell.y = newRelativeY;
        }

        if (this.deathZone) {
            const playerCentre = this.player.centre();
            this.deathZone.x = playerCentre.x;
            this.deathZone.y = playerCentre.y;
        }
    }

    clearEffect(): void {
        if (!this.channelActive) return;
        this.channelActive = false;
        // Set player and target stats back to normal.
        this.clearRoot();

        this.player.body.setMaxVelocity(10000, 10000);

        if (this.emitter) {
            this.emitter.stop();
        }

        // We handle when to start the cooldown. Goes with cooldownDelayAll = true.
        this.durationAnimationTimer.remove();
        this.cooldownTimer = this.setCooldown();
        this.scene.events.emit("spell:enableall", this);
    }

    private clearRoot(): void {
        const target = this.rootedTarget;
        this.rootedTarget = undefined;
        if (target) releaseRoot(target, this);
    }

    cleanup(): void {
        this.clearRoot();
        super.cleanup();
    }

    clearParticleEffect(): void {
        // Stop emitter but let existing particles live out their lifespan
        if (this.emitter && this.gravityWell) {
            this.emitter.destroy();
            this.emitter = undefined;
            this.gravityWell.destroy();
            this.gravityWell = undefined;
        }
        this.scene.events.off("update", this.updateGravityWellPosition, this);
        this.particleAnimationTimer.remove();
    }

    startAnimation(): void {
        this.durationAnimationTimer = this.scene.time.addEvent({
            delay: this.duration * 1000,
            callback: () => {
                if (!this.enabled) this.clearEffect();
            },
            callbackScope: this,
        });
        this.particleAnimationTimer = this.scene.time.addEvent({
            delay: this.particleDuration * 1000,
            callback: () => {
                this.clearParticleEffect();
            },
            callbackScope: this,
        });
        this.setParticles();
    }

    animationUpdate(): void {}
}

export default SiphonSoul;
