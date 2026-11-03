import { SPELL_VALUES } from "@/lib/spellValues";
import { levelFactor } from "@/lib/levelScaling";
import { spellDefDefaults, type SpellOptions } from "@/types/game";
import type Enemy from "@entities/Enemy/Enemy";
import { spellSource } from "@entities/Enemy/events";
import type { GameSceneLike } from "@/types/scene";
import ChanneledBeam from "./ChanneledBeam";
import Spell from "./Spell";
import SearingRayVisual from "./SearingRayVisual";

class SearingRay extends Spell {
    public channelInterruptOnHit = false;
    public channelRequiresTarget = false;
    public duration = SPELL_VALUES.SearingRay.duration;
    private beam?: ChanneledBeam<Enemy>;
    private beamVisual?: SearingRayVisual;

    constructor(config: SpellOptions) {
        super({
            name: "searingray",
            ...spellDefDefaults("SearingRay"),
            cooldownDelayAll: true,
            ...config,
        });
        this.hasAnimation = false;
        this.applyLevel();
    }

    // Use an explicit selection, or prime; never choose an enemy automatically.
    canAutoSelect(): boolean {
        return false;
    }

    applyLevel(): void {
        this.duration =
            SPELL_VALUES.SearingRay.duration * levelFactor(this.spellType, "duration", this.level);
        this.channelDuration = this.duration;
        this.castRange = SPELL_VALUES.SearingRay.maxLength;
    }

    onPrimeCleared(): void {
        // CastingController invokes this immediately before reading channelDuration.
        // Snapshot boons once so losing/gaining them during the channel cannot extend it.
        this.channelDuration =
            this.duration + Math.min(1, this.player.boons.getChildren().length * 0.5);
        super.onPrimeCleared();
    }

    effect(target: Enemy): void {
        this.beam?.cleanup();
        this.beamVisual?.cleanup();
        let lastAim = { ...(target.body?.center ?? { x: target.x, y: target.y }) };
        const aim = () => {
            if (target.alive && target.body) lastAim = { ...target.body.center };
            return lastAim;
        };
        this.beamVisual = new SearingRayVisual(
            this.scene,
            () => this.player.centre(),
            aim,
            () => (this.scene as GameSceneLike).enemies.getChildren() as Enemy[],
            SPELL_VALUES.SearingRay.maxLength
        );
        this.beam = new ChanneledBeam({
            scene: this.scene,
            owner: this,
            caster: this.player,
            aim,
            targets: () => (this.scene as GameSceneLike).enemies.getChildren() as Enemy[],
            maxLength: SPELL_VALUES.SearingRay.maxLength,
            duration: this.channelDuration ?? this.duration,
            interval: SPELL_VALUES.SearingRay.interval,
            visual: { width: 2, color: 0xff8b08, coreColor: 0xfff3ba, depth: 1000 },
            onTouch: (enemy) => {
                enemy.banes.refreshDots();
                const value = this.setValue(SPELL_VALUES.SearingRay.damage);
                enemy.hit({
                    power: value.amount,
                    crit: value.crit,
                    type: "magic",
                    source: spellSource(this.spellType),
                });
            },
            onEnd: () => {
                this.beamVisual?.cleanup();
                this.beamVisual = undefined;
                this.beam = undefined;
                this.cooldownTimer = this.setCooldown();
                this.scene.events.emit("spell:enableall", this);
            },
        });
    }

    interruptChannel(): void {
        this.beam?.interrupt();
    }

    cleanup(): void {
        this.beamVisual?.cleanup();
        this.beamVisual = undefined;
        this.beam?.cleanup();
        this.beam = undefined;
        this.cooldownTimer?.stop();
        this.cooldownTimer = undefined;
        super.cleanup();
    }

    setAnimation(): void {}
    animationUpdate(): void {}
}

export default SearingRay;
