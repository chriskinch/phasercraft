import Spell from "./Spell";
import RangerPet, { rangerPetDefinition } from "@entities/Minion/RangerPet";
import { levelFactor } from "@/lib/levelScaling";
import { SPELL_VALUES } from "@/lib/spellValues";
import { spellDefDefaults } from "@/types/game";
import type { SlotState, SpellOptions, TargetType } from "@/types/game";
import type { GameSceneLike } from "@/types/scene";
import { playerEffectDuration } from "@helpers/playerEffectBonuses";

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
        this.duration = playerEffectDuration(this.spellType, base.duration, this.level);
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
            this.cooldownTimer = this.setCooldown();
            this.onResourceChangeHandler();
        });
        this.setSlotState("alternate");
    }

    protected startCooldown(state: SlotState): void {
        // Summon recovers only after the beast dies; Command recovers on cast.
        if (state === "alternate") super.startCooldown(state);
    }

    checkCooldown(): boolean {
        // A newly started death cooldown is already blocking at counter zero.
        if (this.effectiveCooldown !== 0 && this.slotState === "primary" && this.cooldownTimer)
            return this.cooldownTimer.getValue() === this.effectiveCooldown;
        return super.checkCooldown();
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
