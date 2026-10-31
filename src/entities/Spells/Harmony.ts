import { SPELL_VALUES } from "@/lib/spellValues";
import { levelFactor } from "@/lib/levelScaling";
import { spellDefDefaults } from "@/types/game";
import type { SpellOptions } from "@/types/game";
import { PLAYER_DAMAGE_DEALT } from "@entities/Enemy/events";
import type { PlayerDamageEvent } from "@entities/Enemy/events";
import type { EffectValue } from "@entities/UI/StatusEffects";
import Boon from "./Boon";

class Harmony extends Boon {
    public duration = SPELL_VALUES.Harmony.duration;
    public lifesteal = SPELL_VALUES.Harmony.lifesteal;
    public value: Record<string, EffectValue> = {};
    private cast?: object;
    private expiry?: Phaser.Time.TimerEvent;
    private events?: Phaser.Events.EventEmitter;
    private aura?: Phaser.GameObjects.Graphics;

    constructor(config: SpellOptions) {
        super({ name: "harmony", ...spellDefDefaults("Harmony"), ...config });
        this.hasAnimation = false;
        this.applyLevel();
    }

    applyLevel(): void {
        this.duration =
            SPELL_VALUES.Harmony.duration * levelFactor(this.spellType, "duration", this.level);
        this.lifesteal =
            SPELL_VALUES.Harmony.lifesteal * levelFactor(this.spellType, "lifesteal", this.level);
    }

    effect(): void {
        this.endHarmony();
        const cast = {};
        this.cast = cast;
        this.player.boons.addEffect(this);
        this.events = this.scene.events;
        this.events.on(PLAYER_DAMAGE_DEALT, this.onDamageDealt, this);
        this.events.once("player:dead", this.endHarmony, this);
        this.expiry = this.scene.time.addEvent({
            delay: this.duration * 1000,
            callback: () => {
                if (this.cast === cast) this.endHarmony();
            },
        });
        // A player-owned light/shadow ring follows movement without a global tint.
        const { x, y } = this.player.centre();
        this.aura = this.scene.add
            .graphics({ x: x - this.player.x, y: y - this.player.y })
            .setDepth(1001);
        this.aura.lineStyle(2, 0xffedb0, 0.9);
        this.aura.strokeCircle(-4, 0, 15);
        this.aura.lineStyle(2, 0x956cda, 0.9);
        this.aura.strokeCircle(4, 0, 15);
        this.player.add(this.aura);
    }

    private onDamageDealt(event: PlayerDamageEvent): void {
        if (!this.cast || !this.player.boons.contains(this)) return;
        if (this.player.health.getValue() <= 0) return;
        const heal = event.amount * this.lifesteal;
        if (heal > 0) this.player.health.adjustValue(heal, "heal", false);
    }

    private endHarmony(): void {
        this.events?.off(PLAYER_DAMAGE_DEALT, this.onDamageDealt, this);
        this.events?.off("player:dead", this.endHarmony, this);
        this.events = undefined;
        this.expiry?.remove();
        this.expiry = undefined;
        this.aura?.destroy();
        this.aura = undefined;
        if (!this.cast) return;
        this.cast = undefined;
        this.player.boons.timers[this.name]?.remove();
        delete this.player.boons.timers[this.name];
        if (this.player.boons.contains(this)) this.player.boons.removeEffect(this);
    }

    cleanup(): void {
        this.endHarmony();
        super.cleanup();
    }

    setAnimation(): void {}
    animationUpdate(): void {}
}

export default Harmony;
