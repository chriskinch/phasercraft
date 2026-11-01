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
        // Match the sprite's chunky pixel edges: discrete shades and snapped
        // clusters, rather than overlapping translucent rectangles.
        const palettes = [
            [0xa27c3e, 0xdab15e, 0xffd57d, 0xfff0b4, 0xfffbea],
            [0x62417f, 0x9260bf, 0xbf85ef, 0xe0b8ff, 0xfff3ff],
        ];
        const pixel = (value: number) => Math.round(value);
        palettes.forEach((palette, index) => {
            const phase = this.orbitPhase + index * Math.PI;
            for (let step = 55; step >= 0; step--) {
                const angle = phase - step * 0.05;
                const x = pixel(Math.cos(angle) * 46);
                const y = pixel(Math.sin(angle) * 27);
                const shade = step > 42 ? 0 : step > 27 ? 1 : step > 13 ? 2 : 3;
                aura.fillStyle(palette[shade], 1);
                // Broken, stepped ribbons retain visible individual pixels.
                aura.fillRect(x, y, step % 4 === 0 ? 3 : 2, 1);
            }
            // Sparse detached sparks echo the mockup without obscuring the Monk.
            for (let spark = 0; spark < 5; spark++) {
                const angle = phase - 0.4 - spark * 0.51;
                const offset = spark % 2 === 0 ? 7 : -6;
                const x = pixel(Math.cos(angle) * (46 + offset));
                const y = pixel(Math.sin(angle) * (27 + offset));
                aura.fillStyle(palette[spark % 2 === 0 ? 2 : 3], 1);
                aura.fillRect(x, y, spark % 2 === 0 ? 1 : 2, 1);
            }
            const x = pixel(Math.cos(phase) * 46);
            const y = pixel(Math.sin(phase) * 27);
            // Hard-edged stepped silhouette, coloured rim, bright ivory core.
            aura.fillStyle(palette[0], 1);
            aura.fillRect(x - 6, y - 4, 12, 8);
            aura.fillRect(x - 4, y - 6, 8, 12);
            aura.fillStyle(palette[2], 1);
            aura.fillRect(x - 4, y - 3, 8, 6);
            aura.fillRect(x - 3, y - 4, 6, 8);
            aura.fillStyle(palette[3], 1);
            aura.fillRect(x - 3, y - 2, 6, 4);
            aura.fillRect(x - 2, y - 3, 4, 6);
            aura.fillStyle(palette[4], 1);
            aura.fillRect(x - 2, y - 2, 4, 4);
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
