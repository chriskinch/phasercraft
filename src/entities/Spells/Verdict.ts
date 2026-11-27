import { SPELL_VALUES } from "@/lib/spellValues";
import { spellDefDefaults } from "@/types/game";
import type { SpellOptions, TargetType } from "@/types/game";
import type Enemy from "@entities/Enemy/Enemy";
import type { EffectValue } from "@entities/UI/StatusEffects";
import Spell from "./Spell";
import { spellSource } from "@entities/Enemy/events";
import { playerEffectDuration } from "@helpers/playerEffectBonuses";

// CastingController owns the interruptible wind-up. The judgement lands
// immediately when it completes: no projectile or delayed damage timer.
class Verdict extends Spell {
    public type = "magic";
    public duration: number;
    public value: Record<string, EffectValue> = {};
    public impactGraphic?: Phaser.GameObjects.Graphics;
    public impactTween?: Phaser.Tweens.Tween;

    constructor(config: SpellOptions) {
        super({
            name: "verdict",
            ...spellDefDefaults("Verdict"),
            castTime: SPELL_VALUES.Verdict.castTime,
            ...config,
        });
        this.hasAnimation = false;
        this.duration = SPELL_VALUES.Verdict.duration;
        this.applyLevel();
    }

    applyLevel(): void {
        this.duration = playerEffectDuration(
            this.spellType,
            SPELL_VALUES.Verdict.duration,
            this.level
        );
    }

    effect(target: TargetType | undefined): void {
        const enemy = target as Enemy | undefined;
        if (!enemy?.alive) return;
        const value = this.setValue(SPELL_VALUES.Verdict.damage);
        const bonus = enemy.banes.hasKind("weaken") ? SPELL_VALUES.Verdict.weakenMultiplier : 1;
        enemy.hit({
            power: value.amount * bonus,
            type: this.type,
            crit: value.crit,
            source: spellSource(this.spellType),
        });
        if (enemy.alive)
            enemy.effects.apply({ id: "verdict", source: this, durationMs: this.duration * 1000 });
        this.showImpact(enemy.x, enemy.y);
    }

    showImpact(x: number, y: number): void {
        this.clearImpact();
        const graphic = this.scene.add.graphics({ x, y }).setDepth(990);
        this.impactGraphic = graphic;
        // Gold light at the feet and a broad ivory hammer above the target.
        // Kept in world space so it never covers the fixed mobile controls.
        graphic.lineStyle(3, 0xffd779, 0.9);
        graphic.strokeCircle(0, 0, 23);
        graphic.fillStyle(0xbd8a46);
        graphic.fillRect(-3, -57, 6, 36);
        graphic.fillStyle(0xfff0c2);
        graphic.fillRect(-19, -67, 38, 17);
        graphic.lineStyle(2, 0xffd779);
        graphic.strokeRect(-19, -67, 38, 17);
        this.impactTween = this.scene.tweens.add({
            targets: graphic,
            y: y + 16,
            alpha: 0,
            duration: 350,
            onComplete: () => this.clearImpact(),
        });
    }

    clearImpact(): void {
        this.impactTween?.remove();
        this.impactTween = undefined;
        this.impactGraphic?.destroy();
        this.impactGraphic = undefined;
    }

    cleanup(): void {
        this.clearImpact();
        super.cleanup();
    }

    // Spell calls this virtual hook inside super(), before subclass fields exist.
    // Verdict draws its own impact; there is no effect spritesheet to register.
    setAnimation(): void {}
    animationUpdate(): void {}
}

export default Verdict;
