import Spell from "./Spell";
import { playSfx } from "@services/sfx";
import { SPELL_VALUES } from "@/lib/spellValues";
import { levelFactor } from "@/lib/levelScaling";
import { spellDefDefaults } from "@/types/game";
import type { SpellOptions, TargetType } from "@/types/game";
import type Enemy from "@entities/Enemy/Enemy";
import { spellSource } from "@entities/Enemy/events";

class Shatter extends Spell {
    public type = "magic";
    public shatterBonus = 0;

    constructor(config: SpellOptions) {
        super({
            name: "shatter",
            ...spellDefDefaults("Shatter"),
            ...config,
        });
        this.applyLevel();
    }

    applyLevel(): void {
        this.shatterBonus =
            SPELL_VALUES.Shatter.bonus * levelFactor(this.spellType, "shatter_bonus", this.level);
    }

    effect(target: TargetType | undefined): void {
        const enemy = target as Enemy | undefined;
        if (!enemy?.alive) return;
        this.target = enemy;
        // Read control when cast. Multiple control sources earn the bonus once.
        const controlled = enemy.banes.hasSlow() || enemy.banes.stunned;
        const value = this.setValue(SPELL_VALUES.Shatter.damage);
        const amount = value.amount * (controlled ? 1 + this.shatterBonus : 1);
        enemy.banes.consumeSlows();
        enemy.hit({
            power: amount,
            type: this.type,
            crit: value.crit,
            source: spellSource(this.spellType),
        });
        // Rooted/frozen reactions wait for the control-state system (#698).
    }

    // Reuse the existing ice art explicitly; no shatter-effect sheet exists.
    setAnimation(): void {
        this.scene.anims.create({
            key: "shatter-animation",
            frames: this.scene.anims.generateFrameNumbers("frostbolt-effect", {
                start: 0,
                end: 24,
            }),
            frameRate: 24,
            repeat: 0,
            showOnStart: true,
            hideOnComplete: true,
        });
        this.on("animationupdate", this.animationUpdate);
    }

    startAnimation(): void {
        this.animationUpdate();
        playSfx("explosion");
        super.startAnimation();
    }

    animationUpdate(): void {
        const centre = this.targetCentre();
        if (centre) {
            this.x = centre.x;
            this.y = centre.y;
        }
    }
}

export default Shatter;
