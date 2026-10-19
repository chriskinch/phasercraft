import Spell from "./Spell";
import RangerPet, { rangerPetDefinition } from "@entities/Minion/RangerPet";
import { levelFactor } from "@/lib/levelScaling";
import { SPELL_VALUES } from "@/lib/spellValues";
import { spellDefDefaults } from "@/types/game";
import type { SpellOptions, TargetType } from "@/types/game";
import type { GameSceneLike } from "@/types/scene";

class SummonBeast extends Spell {
    public pet?: RangerPet;
    public duration = 0;
    public buff = 0;
    public statShare = 0;

    constructor(config: SpellOptions) {
        super({ name: "summon-beast", ...spellDefDefaults("SummonBeast"), ...config });
        this.hasAnimation = false;
        this.applyLevel();
    }

    applyLevel(): void {
        const base = SPELL_VALUES.SummonBeast;
        this.duration = base.duration * levelFactor(this.spellType, "duration", this.level);
        this.buff = base.buff * levelFactor(this.spellType, "buff", this.level);
        this.statShare = base.statShare * levelFactor(this.spellType, "stat_share", this.level);
    }

    effect(): void {
        const minion = (this.scene as GameSceneLike).allies?.summon(
            rangerPetDefinition(this.player.stats, this.statShare),
            this.player
        );
        if (!minion) return;
        this.pet?.cleanup();
        this.pet = new RangerPet(minion, () => {
            this.pet = undefined;
            this.setSlotState("primary");
        });
        this.setSlotState("alternate");
    }

    alternateEffect(target: TargetType | undefined): void {
        // Enemy targeting is validated by CastingController before committing.
        if (target && "monster" in target) this.pet?.command(target, this.buff, this.duration);
    }

    onTargetCleared(): void {
        this.pet?.disengage();
    }

    cleanup(): void {
        const pet = this.pet;
        this.pet = undefined;
        pet?.cleanup();
        if (pet?.minion.alive) pet.minion.dismiss();
        this.cooldownTimer?.stop();
        this.cooldownTimer = undefined;
        super.cleanup();
    }

    setAnimation(): void {}
    animationUpdate(): void {}
}

export default SummonBeast;
