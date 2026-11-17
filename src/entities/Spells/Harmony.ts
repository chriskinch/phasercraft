import { restartEffectTimer } from "@entities/UI/restartEffectTimer";
import { SPELL_VALUES } from "@/lib/spellValues";
import { levelFactor } from "@/lib/levelScaling";
import { spellDefDefaults } from "@/types/game";
import type { SpellOptions } from "@/types/game";
import { PLAYER_DAMAGE_DEALT } from "@entities/Enemy/events";
import type { PlayerDamageEvent } from "@entities/Enemy/events";
import type { EffectValue } from "@entities/UI/StatusEffects";
import Boon from "./Boon";

// Approved compact oval: motes sit close beside the shoulders and hips.
const ORBIT_RADIUS_X = 22;
const ORBIT_RADIUS_Y = 14;

class Harmony extends Boon {
    public duration = SPELL_VALUES.Harmony.duration;
    public lifesteal = SPELL_VALUES.Harmony.lifesteal;
    public value: Record<string, EffectValue> = {};
    private cast?: object;
    private expiry?: Phaser.Time.TimerEvent;
    private events?: Phaser.Events.EventEmitter;
    private aura?: Phaser.GameObjects.Graphics;
    private rearAura?: Phaser.GameObjects.Graphics;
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

    refreshDuration(): void {
        restartEffectTimer(this.expiry);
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
        this.rearAura = this.scene.add.graphics({
            x: x - this.player.x,
            y: y - this.player.y,
        });
        // Container child order, rather than depth, places the upper orbit
        // behind the hero while keeping the lower orbit in front.
        this.player.addAt(this.rearAura, 0);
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
        // One revolution every 2.4s. Paired phases keep light/shadow separated.
        this.orbitPhase = (this.orbitPhase + (delta * Math.PI * 2) / 2400) % (Math.PI * 2);
        this.drawOrbit();
    }

    private drawOrbit(): void {
        const front = this.aura;
        const rear = this.rearAura;
        if (!front || !rear) return;
        front.clear();
        rear.clear();
        const layerFor = (y: number) => (y < 0 ? rear : front);
        // Match the sprite's chunky pixel edges: discrete shades and snapped
        // clusters, rather than overlapping translucent rectangles.
        const palettes = [
            [0xa27c3e, 0xdab15e, 0xffd57d, 0xfff0b4, 0xfffbea],
            [0x62417f, 0x9260bf, 0xbf85ef, 0xe0b8ff, 0xfff3ff],
        ] as const;
        const pixel = (value: number) => Math.round(value);
        palettes.forEach((palette, index) => {
            const phase = this.orbitPhase + index * (Math.PI - 0.35);
            // Complementary arcs meet at the other mote, as in the mockup.
            const arcLength = index === 0 ? Math.PI + 0.35 : Math.PI - 0.35;
            const trailSteps = 28;
            for (let step = trailSteps; step >= 0; step--) {
                const progress = step / trailSteps;
                if (step > 6 && step % 7 === 0) continue;
                const angle = phase - progress * arcLength;
                const x = pixel(Math.cos(angle) * ORBIT_RADIUS_X);
                const y = pixel(Math.sin(angle) * ORBIT_RADIUS_Y) + (step % 9 === 0 ? 1 : 0);
                const aura = layerFor(y);
                const shade = progress > 0.2 ? 2 : 3;
                const tailColour =
                    progress > 0.75
                        ? palettes[1 - index]![2]
                        : progress > 0.6
                          ? 0xc6a3c8
                          : palette[shade];
                // A faint coloured fringe sits behind sharp, irregular chips.
                aura.fillStyle(tailColour, progress > 0.75 ? 0.04 : 0.08);
                aura.fillRect(x - 1, y - 1, 4, 3);
                aura.fillStyle(tailColour, progress > 0.83 ? 0.65 : 1);
                aura.fillRect(x, y, step % 5 === 0 ? 3 : 2, step % 13 === 0 ? 2 : 1);
                aura.fillStyle(tailColour, 0.35);
                aura.fillRect(x, y + 1, 2, 1);
                if (progress < 0.39 && step % 3 !== 0) {
                    aura.fillStyle(palette[4], 1);
                    aura.fillRect(x + 1, y, 1, 1);
                }
            }
            // Detached rectangular chips follow the reference's uneven scatter.
            const sparkAngles = [0.1, 0.45, 0.9, 1.55, 2.15, 2.75];
            const sparkOffsets = [3, -3, 4, -2, 3, 2];
            sparkAngles.forEach((lag, spark) => {
                const angle = phase - lag;
                const offset = sparkOffsets[spark]!;
                const x = pixel(Math.cos(angle) * (ORBIT_RADIUS_X + offset));
                const y = Math.max(-15, pixel(Math.sin(angle) * (ORBIT_RADIUS_Y + offset)));
                const aura = layerFor(y);
                aura.fillStyle(palette[spark < 2 ? 3 : 2], spark % 2 === 0 ? 0.9 : 0.65);
                aura.fillRect(x, y, spark % 3 === 0 ? 2 : 1, spark === 0 ? 2 : 1);
            });
        });
        // Render both cores last: neither orbiting trail should cut through one.
        palettes.forEach((palette, index) => {
            const phase = this.orbitPhase + index * (Math.PI - 0.35);
            const x = pixel(Math.cos(phase) * ORBIT_RADIUS_X);
            const y = pixel(Math.sin(phase) * ORBIT_RADIUS_Y);
            const aura = layerFor(y);
            // Crisp stepped light clusters, with a small pixel halo rather
            // than an opaque dark frame around each mote.
            aura.fillStyle(palette[2], 0.1);
            aura.fillRect(x - 7, y - 5, 14, 10);
            aura.fillRect(x - 5, y - 7, 10, 14);
            aura.fillStyle(palette[2], 0.22);
            aura.fillRect(x - 6, y - 4, 12, 8);
            aura.fillRect(x - 4, y - 6, 8, 12);
            aura.fillStyle(palette[2], 0.5);
            aura.fillRect(x - 5, y - 3, 10, 6);
            aura.fillRect(x - 3, y - 5, 6, 10);
            // Unequal stepped tips give the lights the reference's angular
            // diamond silhouette instead of a circular, symmetric badge.
            aura.fillStyle(palette[2], 0.6);
            if (index === 0) {
                aura.fillRect(x - 2, y - 9, 3, 3);
                aura.fillRect(x - 6, y + 4, 3, 3);
            } else {
                aura.fillRect(x + 4, y - 7, 3, 3);
                aura.fillRect(x - 6, y + 4, 3, 3);
            }
            aura.fillStyle(palette[3], 1);
            aura.fillRect(x - 1, y - 5, 2, 1);
            aura.fillRect(x - 2, y - 4, 4, 1);
            aura.fillRect(x - 3, y - 3, 6, 1);
            aura.fillRect(x - 4, y - 2, 8, 4);
            aura.fillRect(x - 3, y + 2, 6, 1);
            aura.fillRect(x - 2, y + 3, 4, 1);
            aura.fillRect(x - 1, y + 4, 2, 1);
            aura.fillStyle(palette[4], 1);
            aura.fillRect(x, y - 2, 2, 1);
            aura.fillRect(x - 1, y - 1, 4, 1);
            aura.fillRect(x - 2, y, 5, 2);
            aura.fillRect(x - 1, y + 2, 3, 1);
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
        this.rearAura?.destroy();
        this.rearAura = undefined;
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
