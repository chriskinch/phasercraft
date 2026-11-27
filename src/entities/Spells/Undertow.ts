import type { GameObjects, Tweens } from "phaser";
import { SPELL_VALUES } from "@/lib/spellValues";
import { levelFactor } from "@/lib/levelScaling";
import { spellDefDefaults } from "@/types/game";
import type { SpellOptions, TargetType } from "@/types/game";
import type { GameSceneLike } from "@/types/scene";
import type Enemy from "@entities/Enemy/Enemy";
import { spellSource } from "@entities/Enemy/events";
import Spell from "./Spell";
import { drawUndertowFrame, UNDERTOW_FRAME_COUNT } from "./undertowVfx";
import { playerEffectDuration } from "@helpers/playerEffectBonuses";

class Undertow extends Spell {
    public type = "magic";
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
        this.duration = playerEffectDuration(
            this.spellType,
            SPELL_VALUES.Undertow.duration,
            this.level
        );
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
            enemy.effects.apply({
                id: "undertow",
                source: this,
                durationMs: this.duration * 1000,
                stats: this.value,
            });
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
        const graphic = this.scene.add.graphics({ x, y }).setDepth(steam ? y + 40 : y - 2);
        this.vfx.push(graphic);
        let frame = 0;
        drawUndertowFrame(graphic, frame, radius, steam);
        const tween = this.scene.tweens.addCounter({
            from: 0,
            to: UNDERTOW_FRAME_COUNT,
            duration: SPELL_VALUES.Undertow.pullMs,
            onUpdate: (animation: Tweens.Tween) => {
                if (!this.vfx.includes(graphic)) return;
                const next = Math.min(
                    UNDERTOW_FRAME_COUNT - 1,
                    Math.floor(animation.getValue() ?? 0)
                );
                if (next === frame) return;
                frame = next;
                drawUndertowFrame(graphic, frame, radius, steam);
            },
            onComplete: () => {
                if (!this.vfx.includes(graphic)) return;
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
