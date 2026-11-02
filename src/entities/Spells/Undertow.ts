import type { GameObjects, Tweens } from "phaser";
import { SPELL_VALUES } from "@/lib/spellValues";
import { levelFactor } from "@/lib/levelScaling";
import { spellDefDefaults } from "@/types/game";
import type { SpellOptions, TargetType } from "@/types/game";
import type { GameSceneLike } from "@/types/scene";
import type Enemy from "@entities/Enemy/Enemy";
import { spellSource } from "@entities/Enemy/events";
import Spell from "./Spell";

class Undertow extends Spell {
    public type = "magic";
    public readonly cc = "slow";
    public duration = SPELL_VALUES.Undertow.duration;
    public radius = SPELL_VALUES.Undertow.radius;
    public value = { speed: (base: number) => -base * SPELL_VALUES.Undertow.slow };
    public vfx: GameObjects.Graphics[] = [];
    public vfxTweens: Tweens.Tween[] = [];

    constructor(config: SpellOptions) {
        super({
            name: "undertow",
            ...spellDefDefaults("Undertow"),
            aoeRadius: SPELL_VALUES.Undertow.radius,
            ...config,
        });
        this.hasAnimation = false;
        this.applyLevel();
    }

    applyLevel(): void {
        this.duration =
            SPELL_VALUES.Undertow.duration * levelFactor(this.spellType, "duration", this.level);
        this.radius =
            SPELL_VALUES.Undertow.radius * levelFactor(this.spellType, "radius", this.level);
        this.aoeRadius = this.radius;
    }

    effect(target: TargetType | undefined): void {
        if (
            !target ||
            !("x" in target) ||
            !("y" in target) ||
            typeof target.x !== "number" ||
            typeof target.y !== "number" ||
            !Number.isFinite(target.x) ||
            !Number.isFinite(target.y)
        )
            return;
        const point = { x: target.x, y: target.y };
        const enemies = (this.scene as GameSceneLike).enemies.getChildren() as Enemy[];
        const inside = enemies.filter(
            (enemy) =>
                enemy.alive &&
                enemy.active &&
                Math.hypot(enemy.x - point.x, enemy.y - point.y) <= this.radius
        );
        // Capture and consume all burns before hits: lethal hits must not discard
        // the reaction, and neighbouring bursts must not change later snapshots.
        const bursts = inside.flatMap((enemy) => {
            if (!enemy.banes.hasDot("burn")) return [];
            const power = enemy.banes.remainingDotDamage("burn");
            enemy.banes.clearDots("burn");
            return [{ x: enemy.x, y: enemy.y, power }];
        });
        const value = this.setValue(SPELL_VALUES.Undertow.damage);
        for (const enemy of inside) {
            enemy.hit({
                power: value.amount,
                type: this.type,
                crit: value.crit,
                source: spellSource(this.spellType),
            });
            if (!enemy.alive) continue;
            enemy.banes.addEffect(this);
            enemy.displaceTo(point, SPELL_VALUES.Undertow.pullMs);
        }
        for (const burst of bursts) {
            this.showTide(burst.x, burst.y, SPELL_VALUES.Undertow.steamRadius, true);
            for (const enemy of enemies) {
                if (
                    enemy.alive &&
                    enemy.active &&
                    Math.hypot(enemy.x - burst.x, enemy.y - burst.y) <=
                        SPELL_VALUES.Undertow.steamRadius
                )
                    enemy.hit({
                        power: burst.power,
                        type: this.type,
                        crit: false,
                        source: spellSource(this.spellType),
                    });
            }
        }
        this.showTide(point.x, point.y, this.radius);
    }

    showTide(x: number, y: number, radius: number, steam = false): void {
        const graphic = this.scene.add.graphics({ x, y }).setDepth(990);
        graphic.lineStyle(3, steam ? 0xe9faff : 0x58cddd, 0.9);
        graphic.strokeEllipse(0, 0, radius * 2, radius);
        graphic.fillStyle(steam ? 0xe9faff : 0x58cddd, 0.18);
        graphic.fillEllipse(0, 0, radius * 2, radius);
        this.vfx.push(graphic);
        const tween = this.scene.tweens.add({
            targets: graphic,
            scaleX: 0.15,
            scaleY: 0.15,
            alpha: 0,
            duration: SPELL_VALUES.Undertow.pullMs,
            onComplete: () => {
                graphic.destroy();
                this.vfx = this.vfx.filter((g) => g !== graphic);
                this.vfxTweens = this.vfxTweens.filter((t) => t !== tween);
            },
        });
        this.vfxTweens.push(tween);
    }

    setAnimation(): void {}
    startAnimation(): void {}
    animationUpdate(): void {}

    cleanup(): void {
        this.vfxTweens.forEach((tween) => tween.remove());
        this.vfxTweens = [];
        this.vfx.forEach((graphic) => graphic.destroy());
        this.vfx = [];
        super.cleanup();
    }
}
export default Undertow;
