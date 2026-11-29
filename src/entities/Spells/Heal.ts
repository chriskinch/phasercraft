import { SPELL_VALUES } from "@/lib/spellValues";
import { swiftPrayerHealingMultiplier } from "@/lib/augments";
import { playerAugments } from "@helpers/playerAugments";
import Spell from "./Spell";
import { healFromSpell } from "./spellHealAugments";
import type { SpellHealTarget } from "./spellHealAugments";
import { spellDefDefaults } from "@/types/game";
import type { SpellOptions, TargetType } from "@/types/game";

class Heal extends Spell {
    public type: string;

    constructor(config: SpellOptions) {
        const defaults = {
            name: "heal",
            ...spellDefDefaults("Heal"),
            type: "heal",
            // Wind-up: interruptible by moving, taking a hit, or casting
            // something else; the resource is only charged on completion.
            castTime: 1,
        };

        super({ ...defaults, ...config });
        this.type = "heal";
    }

    // Swift Prayer: no wind-up (read live, so a swap applies on the next cast).
    windUpTime(): number {
        return this.hasAugment("swiftPrayer") ? 0 : (this.castTime ?? 0);
    }

    effect(target: TargetType): void {
        if (!target || !("health" in target)) return;
        const value = this.setValue(SPELL_VALUES.Heal.healing);
        // Swift Prayer's trade-off: the instant heal heals less.
        const amount = value.amount * swiftPrayerHealingMultiplier(playerAugments());
        healFromSpell(this, target as SpellHealTarget, amount, value.crit, this.type);
    }

    animationUpdate(): void {
        if (
            this.target &&
            typeof this.target === "object" &&
            "x" in this.target &&
            "y" in this.target
        ) {
            this.x = this.target.x as number;
            this.y = this.target.y as number;
        }
    }
}

export default Heal;
