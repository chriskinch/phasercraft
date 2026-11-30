import { costResource, reducedHealthCost } from "@/lib/spellCost";
import { SPELL_VALUES } from "@/lib/spellValues";
import Spell from "./Spell";
import { SPELL_DEFS, spellDefDefaults } from "@/types/game";
import { levelFactor } from "@/lib/levelScaling";
import type { SpellOptions } from "@/types/game";
import { playerEffectDuration } from "@helpers/playerEffectBonuses";
import { playerSchoolBonuses, setBloodFurnaceActive } from "@helpers/playerAugments";

// Ten ticks over 5s: 180 HP → 75 Rage / 180 Mana / 40 Energy at L1.
export const BLOOD_FURNACE_TICK = SPELL_VALUES.BloodFurnace.interval;
export const BLOOD_FURNACE_HP_PER_TICK = SPELL_VALUES.BloodFurnace.hpPerTick;
export const BLOOD_FURNACE_MANA_PER_TICK = SPELL_VALUES.BloodFurnace.manaPerTick;

// Self-cast Life-Tap over time: drains the Occultist's health and restores
// Mana each tick. Runs passively (no channel lock) and never kills the player.
class BloodFurnace extends Spell {
    public type!: string;
    public duration!: number;
    public tickInterval!: number;
    public hpPerTick!: number;
    public manaPerTick!: number;
    public tickTimer: Phaser.Time.TimerEvent | undefined;
    public durationTimer: Phaser.Time.TimerEvent | undefined;
    // L1 values; applyLevel() derives the scaled fields from them.
    private restorationAccrued = 0;
    private restorationDelivered = 0;
    private base!: { duration: number; hpPerTick: number; manaPerTick: number };

    constructor(config: SpellOptions) {
        const defaults = {
            name: "bloodfurnace",
            ...spellDefDefaults("BloodFurnace"),
            type: "magic",
            duration: SPELL_VALUES.BloodFurnace.duration,
            tickInterval: BLOOD_FURNACE_TICK,
            hpPerTick: BLOOD_FURNACE_HP_PER_TICK,
            manaPerTick: BLOOD_FURNACE_MANA_PER_TICK,
        };

        super({ ...defaults, ...config });
        this.hasAnimation = false;
        const { duration, hpPerTick, manaPerTick } = this;
        this.base = { duration, hpPerTick, manaPerTick };
        this.applyLevel();
    }

    applyLevel(): void {
        this.duration = playerEffectDuration(
            this.spellType,
            this.base.duration,
            this.level,
            SPELL_VALUES.BloodFurnace.durationTick
        );
        // The drain is a health cost: its school's health-cost cut (Hunger)
        // applies; the mana restored is unchanged. Re-derived live (Spell's
        // watchSchoolBonuses → setLevel).
        this.hpPerTick = reducedHealthCost(
            this.base.hpPerTick * levelFactor(this.spellType, "hpPerTick", this.level),
            playerSchoolBonuses(SPELL_DEFS.BloodFurnace.school)
        );
        this.manaPerTick =
            this.base.manaPerTick * levelFactor(this.spellType, "manaPerTick", this.level);
    }

    effect(): void {
        this.endFurnace();
        // Crimson Engine reads live at each hit; the furnace only reports it is burning.
        setBloodFurnaceActive(true);
        this.restorationAccrued = 0;
        this.restorationDelivered = 0;
        const ticks = Math.round(this.duration / this.tickInterval);
        this.tickTimer = this.scene.time.addEvent({
            delay: this.tickInterval * 1000,
            repeat: ticks - 1,
            callback: this.burn,
            callbackScope: this,
        });
        this.durationTimer = this.scene.time.addEvent({
            delay: this.duration * 1000 + 1,
            callback: this.endFurnace,
            callbackScope: this,
        });
        this.scene.events.once("player:dead", this.endFurnace, this);
    }

    burn(): void {
        const { health, resource } = this.player;
        // Never let a tick kill the player: end early instead of burning the last HP.
        if (!this.player.alive || health.getValue() - this.hpPerTick <= 0) {
            this.endFurnace();
            return;
        }
        health.adjustValue(-this.hpPerTick, "physical", false);
        const ratio =
            SPELL_VALUES.BloodFurnace.resourcePerTick[costResource(resource.name)] /
            SPELL_VALUES.BloodFurnace.manaPerTick;
        this.restorationAccrued += this.manaPerTick * ratio;
        const whole = Math.floor(this.restorationAccrued + 1e-9);
        const amount = whole - this.restorationDelivered;
        this.restorationDelivered = whole;
        if (amount > 0) resource.adjustValue(amount);
    }

    endFurnace(): void {
        setBloodFurnaceActive(false);
        this.tickTimer?.remove();
        this.tickTimer = undefined;
        this.durationTimer?.remove();
        this.durationTimer = undefined;
        this.scene?.events.off("player:dead", this.endFurnace, this);
    }

    cleanup(): void {
        this.endFurnace();
        super.cleanup();
    }
}

export default BloodFurnace;
