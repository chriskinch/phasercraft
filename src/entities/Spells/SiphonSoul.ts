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
import { soulTetherDrain } from "@/lib/augments";
import type { GameSceneLike } from "@/types/scene";

type ParticleEmitter = Phaser.GameObjects.Particles.ParticleEmitter;
type GravityWell = Phaser.GameObjects.Particles.GravityWell;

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
    // Soul Tether's second drain: its enemy while linked, and its emitter and
    // well while its particles live. Released in clearParticleEffect()/cleanup().
    public tetherTarget?: Enemy;
    public tetherEmitter?: ParticleEmitter;
    public tetherWell?: GravityWell;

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

        [this.emitter, this.gravityWell] = this.createDrain(target, 0.75);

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

    // A drain stream from `source` into the player: globs at `scale` size, one
    // per interval, pulled to the player's body centre by the returned well.
    private createDrain(source: Enemy, scale: number): [ParticleEmitter, GravityWell] {
        const emitter = this.scene.add.particles(source.x, source.y, "siphon-soul", {
            frame: new Array(5).fill(null).map((a, i) => `health_glob_00${i}`),
            lifespan: this.particleDuration * 1000,
            speed: 15,
            frequency: SPELL_VALUES.SiphonSoul.interval * 1000,
            scale,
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
        emitter.startFollow(source, -emitter.x, -emitter.y);

        // Particles drain into the player's body centre, not the sprite origin.
        const playerCentre = this.player.centre();
        const well = emitter.createGravityWell({
            x: playerCentre.x - emitter.x,
            y: playerCentre.y - emitter.y,
            power: 1,
            epsilon: 50,
            gravity: 20,
        });
        return [emitter, well];
    }

    // Soul Tether (legendary, read live at each cast): a second drain from the
    // nearest other live enemy within `range` px of the target, at `scale` × the
    // drain's damage and healing per particle (smaller globs). It breaks (stops
    // emitting; drained particles still return and heal) when the channel ends
    // or either enemy dies or despawns, and never re-links within the cast.
    startTether(): void {
        this.releaseTether();
        const tether = soulTetherDrain(this.augmentParams("soulTether"));
        const target = this.target as Enemy | undefined;
        if (!tether || !target || !this.channelActive) return;
        const second = this.nearestOtherEnemy(target, tether.range);
        if (!second) return;
        const value = this.setValue(SPELL_VALUES.SiphonSoul.damage);
        const amount = value.amount * tether.scale;
        this.tetherTarget = second;
        [this.tetherEmitter, this.tetherWell] = this.createDrain(second, 0.5);
        this.scene.events.on("update", this.updateTether, this);

        this.tetherEmitter.onParticleEmit(() => {
            if (this.tetherTarget === second && this.linked(second)) {
                second.hit({
                    power: amount,
                    type: this.type,
                    crit: false,
                    source: spellSource(this.spellType),
                });
            }
        });

        this.tetherEmitter.onParticleDeath(() => {
            // Same heal path as the drain, so Glutton shields this overheal too.
            this.healParticle(amount * effectStrengthMultiplier("healing", playerEffectBonuses()));
        });
    }

    private linked(enemy: Enemy): boolean {
        return enemy.alive && enemy.active !== false;
    }

    // The nearest live enemy other than `target` within `range` px of it.
    // Reads a copy of the (live) group.
    private nearestOtherEnemy(target: Enemy, range: number): Enemy | null {
        const enemies = [
            ...((this.scene as GameSceneLike).enemies?.getChildren() ?? []),
        ] as Enemy[];
        let best: Enemy | null = null;
        let bestDistance = range;
        for (const enemy of enemies) {
            if (enemy === target || !this.linked(enemy)) continue;
            const d = Math.hypot(enemy.x - target.x, enemy.y - target.y);
            if (d <= bestDistance) {
                best = enemy;
                bestDistance = d;
            }
        }
        return best;
    }

    // Per frame while tether particles live: break the link when an end is
    // gone, and keep the well on the player.
    updateTether(): void {
        const second = this.tetherTarget;
        if (second && !(this.linked(second) && this.linked(this.target as Enemy))) {
            this.breakTether();
        }
        if (this.tetherEmitter && this.tetherWell) {
            const playerCentre = this.player.centre();
            this.tetherWell.x = playerCentre.x - this.tetherEmitter.x;
            this.tetherWell.y = playerCentre.y - this.tetherEmitter.y;
        }
    }

    // Stop the second drain emitting; particles already drained live on.
    breakTether(): void {
        if (!this.tetherTarget) return;
        this.tetherTarget = undefined;
        this.tetherEmitter?.stop();
        this.tetherEmitter?.stopFollow();
    }

    // Tear the second drain down (its particles end). Idempotent.
    releaseTether(): void {
        this.breakTether();
        this.scene?.events.off("update", this.updateTether, this);
        this.tetherEmitter?.destroy();
        this.tetherEmitter = undefined;
        this.tetherWell?.destroy();
        this.tetherWell = undefined;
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
        this.breakTether();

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
        this.releaseTether();
        this.clearRoot();
        super.cleanup();
    }

    clearParticleEffect(): void {
        this.releaseTether();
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
        this.startTether();
    }

    animationUpdate(): void {}
}

export default SiphonSoul;
