import SecondDawnVfx from "./SecondDawnVfx";
import Boon from "./Boon";
import { SPELL_VALUES } from "@/lib/spellValues";
import { levelFactor } from "@/lib/levelScaling";
import { spellDefDefaults, type SpellOptions } from "@/types/game";
import { restartEffectTimer } from "@entities/UI/restartEffectTimer";

class SecondDawn extends Boon {
    public duration = SPELL_VALUES.SecondDawn.duration;
    public healPct = SPELL_VALUES.SecondDawn.heal_pct;
    public value = {};
    private expiry?: Phaser.Time.TimerEvent;
    private vfx?: SecondDawnVfx;
    private burst?: SecondDawnVfx;
    private release?: () => void;

    constructor(config: SpellOptions) {
        super({ name: "seconddawn", ...spellDefDefaults("SecondDawn"), ...config });
        this.hasAnimation = false;
        this.applyLevel();
    }

    applyLevel(): void {
        this.duration =
            SPELL_VALUES.SecondDawn.duration * levelFactor(this.spellType, "duration", this.level);
        this.healPct =
            SPELL_VALUES.SecondDawn.heal_pct * levelFactor(this.spellType, "heal_pct", this.level);
    }

    effect(): void {
        const health = this.player.health;
        if (!("registerLethalInterceptor" in health)) return;
        this.endEffect();
        this.burst?.cleanup();
        this.burst = undefined;
        this.vfx = new SecondDawnVfx(this.scene, this.player);
        this.player.boons.addEffect(this);
        this.release = health.registerLethalInterceptor(() => {
            const visual = this.vfx;
            this.vfx = undefined;
            this.endEffect();
            this.burst = visual;
            visual?.trigger(this.healPct);
            // Consume before refresh, so the protection cannot refresh itself.
            this.player.boons.refreshActive();
            this.player.health.adjustValue(
                this.player.health.stats.max * this.healPct,
                "heal",
                false
            );
        });
        this.expiry = this.scene.time.delayedCall(this.duration * 1000, this.endEffect, [], this);
        this.scene.events.once("player:dead", this.endEffect, this);
    }

    refreshDuration(): void {
        restartEffectTimer(this.expiry);
    }

    endEffect(): void {
        this.vfx?.cleanup();
        this.vfx = undefined;
        this.release?.();
        this.release = undefined;
        this.expiry?.remove();
        this.expiry = undefined;
        this.scene?.events.off("player:dead", this.endEffect, this);
        this.player.boons.timers[this.name]?.remove();
        delete this.player.boons.timers[this.name];
        if (this.player.boons.contains(this)) this.player.boons.removeEffect(this);
    }

    cleanup(): void {
        this.burst?.cleanup();
        this.burst = undefined;
        this.endEffect();
        super.cleanup();
    }
    setAnimation(): void {}
    animationUpdate(): void {}
}
export default SecondDawn;
