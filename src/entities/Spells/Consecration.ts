import { SPELL_VALUES } from "@/lib/spellValues";
import Spell from "./Spell";
import { healFromSpell } from "./spellHealAugments";
import AreaEffect from "../Weapons/AreaEffect";
import { spellDefDefaults } from "@/types/game";
import type { SpellOptions } from "@/types/game";
import type Enemy from "@entities/Enemy/Enemy";
import { spellSource } from "@entities/Enemy/events";

class Consecration extends Spell {
    public type: string;
    public range: number;
    public cap: number;
    public lifespan: number;
    public item!: AreaEffect;

    constructor(config: SpellOptions) {
        const defaults = {
            name: "consecration",
            ...spellDefDefaults("Consecration"),
            type: "magic",
            range: 80,
            cap: 5,
            lifespan: SPELL_VALUES.Consecration.lifespan,
        };

        super({ ...defaults, ...config });

        this.hasAnimation = false;
        this.type = "magic";
        this.range = 80;
        this.cap = 5;
        this.lifespan = SPELL_VALUES.Consecration.lifespan;
    }

    areaEffect(): void {
        this.item = new AreaEffect(
            this.scene,
            this.player.x,
            this.player.y + 14,
            this.lifespan,
            this.range
        );
        this.item.on("enemy:area:overlap", this.effect, this);
        this.item.on("player:area:overlap", this.playerEffect, this);
    }

    effect(target?: Enemy): void {
        if (target?.body) {
            const value = this.setValue(SPELL_VALUES.Consecration.damage);
            target.hit({
                power: value.amount * SPELL_VALUES.Consecration.damageMultiplier,
                type: this.type,
                source: spellSource(this.spellType),
            });
        } else {
            this.areaEffect();
        }
    }

    playerEffect(): void {
        const value = this.setValue(SPELL_VALUES.Consecration.healing);
        healFromSpell(this, this.player, value.amount);
    }

    // Override and remove the default spell animation functions.
    setAnimation(): void {}
    animationUpdate(): void {}
    startAnimation(): void {}
}

export default Consecration;
