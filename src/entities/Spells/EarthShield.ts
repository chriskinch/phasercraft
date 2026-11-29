import { SPELL_VALUES, earthShieldCapacity } from "@/lib/spellValues";
import Spell from "./Spell";
import { spellDefDefaults } from "@/types/game";
import type { SpellOptions, ArcadeCollisionObject } from "@/types/game";
import type Enemy from "@entities/Enemy/Enemy";
import type { Types, Physics } from "phaser";
import type { GameSceneLike } from "@/types/scene";
import { spellSource } from "@entities/Enemy/events";

const BEDROCK_DR_SOURCE = "bedrock";

class EarthShield extends Spell {
    public type: string;
    public lifespan: number;
    public rate: number;
    public capacity: number;
    public charges: number;
    public ready: boolean;
    public radius: number;
    public lifespanTimer: Phaser.Time.TimerEvent | null = null;
    public motion: Phaser.Tweens.Tween | null = null;
    public throttleDelay!: Phaser.Time.TimerEvent;
    public body!: Phaser.Physics.Arcade.Body;

    constructor(config: SpellOptions) {
        const defaults = {
            name: "earthshield",
            ...spellDefDefaults("EarthShield"),
            type: "magic",
            lifespan: SPELL_VALUES.EarthShield.lifespan,
            rate: 250,
            capacity: SPELL_VALUES.EarthShield.capacity,
            charges: SPELL_VALUES.EarthShield.capacity,
            ready: true,
            cooldownDelay: true,
        };
        super({ ...defaults, ...config });

        this.type = "magic";
        this.lifespan = SPELL_VALUES.EarthShield.lifespan;
        this.rate = 250;
        this.capacity = SPELL_VALUES.EarthShield.capacity;
        this.charges = SPELL_VALUES.EarthShield.capacity;
        this.ready = true;
        this.radius = 40;
    }

    // Bedrock: more charges, read live so a swapped passive applies next cast.
    effect(): void {
        this.capacity = earthShieldCapacity(this.augmentParams("bedrock"));
        this.charges = this.capacity;
        this.setScale(1);
        this.setVisible(true);
        this.scene.physics.world.enable(this);
        // this.body.syncBounds = true;
        this.body.isCircle = true;
        this.body.setCircle(30);
        this.body.setOffset(40, 20);
        this.body.immovable = true;
        this.scene.physics.add.collider(
            (this.scene as GameSceneLike).active_enemies,
            this,
            this.touch,
            undefined,
            this
        );
        this.lifespanTimer = this.scene.time.addEvent({
            delay: this.lifespan * 1000,
            callback: () => {
                this.end();
            },
            callbackScope: this,
        });
        if (this.motion) this.motion.restart();
    }

    throttle(): Phaser.Time.TimerEvent {
        return this.scene.time.addEvent({
            delay: this.rate,
            callback: () => {
                this.ready = true;
                this.throttleDelay.remove(false);
            },
            callbackScope: this,
        });
    }

    end(): void {
        this.cooldownTimer = this.setCooldown();
        this.monitorSpell();
        if (this.motion) this.motion.remove();
        this.motion = null;
        if (this.anims.currentAnim) this.anims.currentAnim.resume();
        if (this.lifespanTimer) this.lifespanTimer.remove();
        this.lifespanTimer = null;
        this.charges = this.capacity;
        this.body.setEnable(false);
        this.setVisible(false);
        this.setScale(1);
    }

    // Arcade collide callback against `active_enemies`, so the object is an Enemy.
    touch(object: ArcadeCollisionObject): void {
        const enemy = object as Enemy;
        if (this.ready) {
            const value = this.setValue(SPELL_VALUES.EarthShield.damage);
            enemy.hit({
                power: value.amount,
                type: this.type,
                crit: value.crit,
                source: spellSource(this.spellType),
            });
            this.charges--;
            this.spendCharge();
            this.setScale(this.charges / this.capacity);
            // Not ready until delay timer completes.
            this.ready = false;
            this.throttleDelay = this.throttle();
        }
        if (this.charges <= 0) this.end();
    }

    // One seam for a charge being used (a finale such as Quake Shell's reads
    // `charges` here). Bedrock: +DR per charge used until the shield's lifespan
    // would end (spending the last charge ends the shield, not the DR).
    spendCharge(): void {
        const bedrock = this.augmentParams("bedrock");
        if (!bedrock) return;
        const remainingMs = this.lifespanTimer?.getRemaining() ?? this.lifespan * 1000;
        this.player.grantDamageReduction(BEDROCK_DR_SOURCE, {
            pctPerStack: bedrock.damageReductionPctPerCharge,
            durationMs: remainingMs,
            maxStacks: this.capacity,
        });
    }

    animationStart(): void {
        const centre = this.targetCentre();
        if (centre) this.setPosition(centre.x + this.radius, centre.y);
    }

    animationUpdate(): void {
        if (!this.anims.currentAnim) return;
        const frames = this.anims.currentAnim.frames.length - 1;
        const end = this.anims.currentAnim.frames[frames];
        if (this.anims.currentFrame === end) {
            this.anims.currentAnim.pause();
            this.motion = this.startMotion();
        }
    }

    startMotion(): Phaser.Tweens.Tween {
        return this.scene.tweens.addCounter({
            from: 0,
            to: 360,
            repeat: -1,
            duration: 3000,
            delay: 250,
            onUpdate: () => {
                const centre = this.targetCentre();
                if (!centre) return;

                const targetX = centre.x;
                const targetY = centre.y;

                const time = Math.floor(this.motion?.getValue() ?? 0);
                const angle = (Math.PI / 180) * time;
                this.x = Math.cos(angle) * this.radius + targetX;
                this.y = -Math.sin(angle) * (this.radius * 0.75) + targetY; // 0.75 to squash the radius for perspective.
                // Crazy depth sorting. If spell is south of target it must go over all entities.
                // If it's north of target it need to go between the target and all entities hence
                // the sub pixel numbers.
                const sub_depth = (this.y - targetY) / this.radius;
                this.y > targetY ? this.setDepth(10000) : this.setDepth(targetY + sub_depth);
            },
        });
    }
}

export default EarthShield;
