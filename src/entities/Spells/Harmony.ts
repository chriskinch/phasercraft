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
    private orbitPhase = 0;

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
        // Player-local pixels follow movement; the scene update pauses with gameplay.
        const { x, y } = this.player.centre();
        this.aura = this.scene.add
            .graphics({ x: x - this.player.x, y: y - this.player.y })
            .setDepth(1001);
        this.player.add(this.aura);
        this.orbitPhase = -Math.PI / 4;
        this.drawOrbit();
        this.events.on("update", this.updateOrbit, this);
    }

    private updateOrbit(_time: number, delta: number): void {
        if (!this.player.boons.contains(this)) {
            this.endHarmony();
            return;
        }
        // One revolution every 2.4s. Opposite phases keep light/shadow balanced.
        this.orbitPhase = (this.orbitPhase + (delta * Math.PI * 2) / 2400) % (Math.PI * 2);
        this.drawOrbit();
    }

    private drawOrbit(): void {
        const aura = this.aura;
        if (!aura) return;
        aura.clear();
        const colours = [0xffdf86, 0xae83ef];
        colours.forEach((colour, index) => {
            const phase = this.orbitPhase + index * Math.PI;
            // Separate fading half-arcs leave the character's centre clear.
            for (let step = 22; step >= 0; step--) {
                const angle = phase - step * 0.11;
                const x = Math.round(Math.cos(angle) * 28);
                const y = Math.round(Math.sin(angle) * 15);
                const alpha = (1 - step / 23) * 0.7;
                aura.fillStyle(colour, alpha * 0.2);
                aura.fillRect(x - 2, y - 2, 5, 5);
                aura.fillStyle(colour, alpha);
                aura.fillRect(x, y, 1, 1);
            }
            const x = Math.round(Math.cos(phase) * 28);
            const y = Math.round(Math.sin(phase) * 15);
            aura.fillStyle(colour, 0.12);
            aura.fillRect(x - 5, y - 5, 11, 11);
            aura.fillStyle(colour, 0.28);
            aura.fillRect(x - 3, y - 3, 7, 7);
            aura.fillStyle(colour, 1);
            aura.fillRect(x - 2, y - 1, 5, 3);
            aura.fillRect(x - 1, y - 2, 3, 5);
            aura.fillStyle(index === 0 ? 0xfff9de : 0xeee2ff, 1);
            aura.fillRect(x - 1, y - 1, 2, 2);
        });
    }

    private onDamageDealt(event: PlayerDamageEvent): void {
        if (!this.cast || !this.player.boons.contains(this)) return;
        if (this.player.health.getValue() <= 0) return;
        const heal = event.amount * this.lifesteal;
        if (heal > 0) this.player.health.adjustValue(heal, "heal", false);
    }

    private endHarmony(): void {
        this.events?.off("update", this.updateOrbit, this);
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
