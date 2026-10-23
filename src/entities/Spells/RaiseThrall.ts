import Spell from "./Spell";
import ThrallAura, { thrallDefinition } from "@entities/Minion/ThrallAura";
import { levelFactor } from "@/lib/levelScaling";
import { spellDefDefaults } from "@/types/game";
import type { SpellOptions } from "@/types/game";
import type { GameSceneLike } from "@/types/scene";

class RaiseThrall extends Spell {
    public aura?: ThrallAura;
    public powerFactor = 1;
    public healthFactor = 1;

    constructor(config: SpellOptions) {
        super({ name: "raise-thrall", ...spellDefDefaults("RaiseThrall"), ...config });
        this.hasAnimation = false;
        this.applyLevel();
    }

    applyLevel(): void {
        this.powerFactor = levelFactor(this.spellType, "power", this.level);
        this.healthFactor = levelFactor(this.spellType, "health", this.level);
    }

    effect(): void {
        // Allies replaces the old thrall (cap 1) before spawning the new one.
        const minion = (this.scene as GameSceneLike).allies?.summon(
            thrallDefinition(this.player.stats, this.powerFactor, this.healthFactor),
            this.player
        );
        if (!minion) return;
        this.aura?.cleanup();
        this.aura = new ThrallAura(minion);
    }

    cleanup(): void {
        const aura = this.aura;
        this.aura = undefined;
        aura?.cleanup();
        if (aura?.minion.alive) aura.minion.dismiss();
        super.cleanup();
    }

    setAnimation(): void {}
    animationUpdate(): void {}
}

export default RaiseThrall;
