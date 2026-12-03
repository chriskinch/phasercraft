import { Math as PhaserMath } from "phaser";
import Spell from "./Spell";
import RangerPet, { rangerPetDefinition } from "@entities/Minion/RangerPet";
import { levelFactor } from "@/lib/levelScaling";
import { SPELL_VALUES, primalBondHeal, summonBeastPack } from "@/lib/spellValues";
import { spellDefDefaults } from "@/types/game";
import type { SlotState, SpellOptions, TargetType } from "@/types/game";
import type { GameSceneLike } from "@/types/scene";
import type Enemy from "@entities/Enemy/Enemy";
import type Minion from "@entities/Minion/Minion";
import { playerEffectDuration } from "@helpers/playerEffectBonuses";

// Horizontal gap (px) between a pack's beasts at the summon; each then takes
// its own formation slot (Allies).
export const BEAST_SPAWN_SPACING = 32;

class SummonBeast extends Spell {
    // The live pack, oldest first: one beast, or Pack Leader's `beasts`.
    public pets: RangerPet[] = [];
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

    // One cast raises the whole pack (Pack Leader: `beasts` at `statsPct` %
    // stats each, read at the cast), side by side at the player. Summon is
    // only castable with no beast alive; a recast still releases any old pack
    // first, so it replaces the whole pack.
    effect(): void {
        const allies = (this.scene as GameSceneLike).allies;
        if (!allies) return;
        this.releasePets();
        const pack = summonBeastPack(this.augmentParams("packLeader"));
        const definition = rangerPetDefinition(this.player.stats, this.statShare, pack);
        const { x, y } = this.player;
        const minions: Minion[] = [];
        for (let i = 0; i < pack.beasts; i++) {
            const offset = (i - (pack.beasts - 1) / 2) * BEAST_SPAWN_SPACING;
            const minion = allies.summon(definition, { x: x + offset, y });
            if (minion) minions.push(minion);
        }
        if (minions.length === 0) return;
        this.pets = minions.map((minion) => {
            const pet: RangerPet = new RangerPet(minion, () => this.onPetGone(pet));
            return pet;
        });
        this.setSlotState("alternate");
    }

    // A beast died or was destroyed: Command stays while any beast lives; the
    // last one gone returns the slot to Summon and starts its cooldown.
    private onPetGone(pet: RangerPet): void {
        this.pets = this.pets.filter((other) => other !== pet);
        if (this.pets.length > 0) return;
        this.setSlotState("primary");
        this.cooldownTimer = this.setCooldown();
        this.onResourceChangeHandler();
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

    // Command applies to every beast in the pack, each through `commandBeast`.
    alternateEffect(target: TargetType | undefined): void {
        // Enemy targeting is validated by CastingController before committing.
        if (!target || !("monster" in target)) return;
        for (const pet of this.pets) this.commandBeast(pet, target);
    }

    // One beast's Command: the seam a per-beast Command augment (Primal Bond)
    // extends, so it applies to every beast of a Pack Leader pack.
    protected commandBeast(pet: RangerPet, target: Enemy): void {
        pet.command(target, this.buff, this.duration);
        this.primalBond(pet, target);
    }

    // Primal Bond (read live at each Command): heals the beast `healPct` % of
    // its max health, then it taunts the Command target and every live enemy
    // within `tauntRadiusPx` of it for `tauntSec` (boss resistance halves it).
    // The enemy group is snapshotted before any taunt lands.
    private primalBond(pet: RangerPet, target: Enemy): void {
        const primalBond = this.augmentParams("primalBond");
        const minion = pet.minion;
        if (!primalBond || !minion.alive || !target.alive) return;
        pet.heal(primalBondHeal(minion.health.stats.max, primalBond));
        const enemies = [
            ...(((this.scene as GameSceneLike).enemies?.getChildren() ?? []) as Enemy[]),
        ];
        const near = enemies.filter(
            (enemy) =>
                enemy !== target &&
                PhaserMath.Distance.BetweenPoints(minion, enemy) <= primalBond.tauntRadiusPx
        );
        pet.taunt([target, ...near], primalBond.tauntSec * 1000);
    }

    onTargetCleared(): void {
        for (const pet of this.pets) pet.disengage();
    }

    // Releases every beast's listeners and buff, then dismisses the living
    // ones (no death callback: the pet is cleaned first). Idempotent.
    private releasePets(): void {
        const pets = this.pets;
        this.pets = [];
        for (const pet of pets) {
            pet.cleanup();
            if (pet.minion.alive) pet.minion.dismiss();
        }
    }

    cleanup(): void {
        this.releasePets();
        this.cooldownTimer?.stop();
        this.cooldownTimer = undefined;
        super.cleanup();
    }

    setAnimation(): void {}
    animationUpdate(): void {}
}

export default SummonBeast;
