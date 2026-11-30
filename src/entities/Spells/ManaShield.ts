import { SPELL_VALUES } from "@/lib/spellValues";
import Spell from "./Spell";
import { spellDefDefaults } from "@/types/game";
import type { SpellOptions } from "@/types/game";
import type Player from "@entities/Player/Player";

class ManaShield extends Spell {
    public type: string;

    constructor(config: SpellOptions) {
        const defaults = {
            name: "manashield",
            ...spellDefDefaults("ManaShield"),
            type: "magic",
            cooldownDelay: true,
            loop: true,
        };
        super({ ...defaults, ...config });
        this.setTint(0x8bc2f8).setAlpha(0.5);
        this.type = "magic";
    }

    effect(target: Player): void {
        this.setVisible(true);
        const value = this.setValue(SPELL_VALUES.ManaShield.shield);
        // Layered Ward (legendary): the shield holds extra charges, read live at
        // cast. Each charge is a full shield raised once the last one breaks.
        const charges = Math.max(1, this.augmentParams("layeredWard")?.charges ?? 1);
        this.raiseLayer(target, value.amount, charges - 1);
    }

    // Raise one layer of the shield; when it breaks, raise the next while
    // charges remain, else end the spell.
    private raiseLayer(target: Player, amount: number, remaining: number): void {
        target.shield.adjustValue(amount);
        target.shield.once(
            "shield:depleted",
            remaining > 0 ? () => this.raiseLayer(target, amount, remaining - 1) : this.end,
            this
        );
    }

    end(): void {
        this.cooldownTimer = this.setCooldown();
        this.monitorSpell();
        this.setVisible(false);
    }

    animationUpdate(): void {
        const centre = this.targetCentre();
        if (centre) this.setPosition(centre.x, centre.y);
    }
}

export default ManaShield;
