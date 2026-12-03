import { GameObjects, Scenes } from "phaser";
import type { Events, Time } from "phaser";
import { BESTIARY_SPRITE_SCALE } from "@/config/creatureSize";
import type { PlayerStats } from "@/types/game";
import type Enemy from "@entities/Enemy/Enemy";
import type Minion from "./Minion";
import type { MinionSummon } from "./Allies";

export const RANGER_PET_TINT = 0x66ff99;

// How many beasts one Summon Beast cast raises and the multiplier on each
// one's attack power and max health (Pack Leader: `summonBeastPack`).
export interface BeastPack {
    beasts: number;
    statsMultiplier: number;
}

export const LONE_BEAST: Readonly<BeastPack> = Object.freeze({ beasts: 1, statsMultiplier: 1 });

// Allies owns spawning, cap enforcement, physics and the creature lifecycle.
// The cap is the pack size, so a pack's beasts never replace each other.
export function rangerPetDefinition(
    stats: PlayerStats,
    share: number,
    { beasts, statsMultiplier }: BeastPack = LONE_BEAST
): MinionSummon {
    return {
        source: "SummonBeast",
        key: "boar",
        cap: beasts,
        duration: null,
        mode: "defend",
        combat_type: "melee",
        sprite_scale: BESTIARY_SPRITE_SCALE,
        stats: {
            attack_power: (stats.attack_power ?? 0) * share * statsMultiplier,
            health_max: (stats.health_max ?? 0) * 2 * statsMultiplier,
            health_regen_rate: stats.health_regen_rate ?? 1,
            health_regen_value: (stats.health_regen_value ?? 0) * 2,
            attack_speed: stats.attack_speed ?? 1,
            speed: (stats.speed ?? 60) * 1.1,
            range: 40,
        },
    };
}

// Pet-specific command/buff ownership around the existing Minion entity.
class RangerPet {
    public timer?: Time.TimerEvent;
    private base?: Pick<Minion["stats"], "attack_power" | "attack_speed">;
    private events: Events.EventEmitter;
    // Enemies this beast's taunt (Primal Bond) was put on: cleared from them
    // when it goes, so no enemy is held by a beast that is gone.
    private taunted = new Set<Enemy>();
    private cleaned = false;

    constructor(
        public readonly minion: Minion,
        private readonly onGone: () => void
    ) {
        this.events = minion.scene.events;
        minion.monster.setTint(RANGER_PET_TINT);
        minion.once("minion:dead", this.gone, this);
        minion.once(GameObjects.Events.DESTROY, this.gone, this);
        this.events.once(Scenes.Events.SHUTDOWN, this.cleanup, this);
    }

    command(target: Enemy, buff: number, duration: number): void {
        if (this.cleaned || !this.minion.alive || !target.alive) return;
        const minion = this.minion;
        minion.target = null;
        minion.provoker = null;
        minion.focus(target);
        this.clearBuff();
        this.base = {
            attack_power: minion.stats.attack_power,
            attack_speed: minion.stats.attack_speed,
        };
        minion.stats.attack_power *= 1 + buff;
        minion.stats.attack_speed *= 1 - buff;
        this.timer = minion.scene.time.delayedCall(duration * 1000, this.clearBuff, [], this);
    }

    /** Heals the beast by `amount` (up to its max health), with combat text. */
    heal(amount: number): void {
        if (this.cleaned || !this.minion.alive) return;
        const { health } = this.minion;
        const healed = Math.min(amount, health.stats.max - health.getValue());
        if (healed > 0) health.adjustValue(healed, "heal", false);
    }

    /**
     * Taunts each live enemy for `durationMs`: it fights this beast at any
     * distance (Enemy.taunter). A taunt is a CC, so boss resistance shortens it.
     */
    taunt(enemies: readonly Enemy[], durationMs: number): void {
        if (this.cleaned || !this.minion.alive) return;
        for (const enemy of this.taunted) if (!enemy.alive) this.taunted.delete(enemy);
        for (const enemy of enemies) {
            if (!enemy.alive || !enemy.effects) continue;
            enemy.effects.apply({ id: "taunt", source: this.minion, durationMs });
            this.taunted.add(enemy);
        }
    }

    private clearTaunts(): void {
        const enemies = [...this.taunted];
        this.taunted.clear();
        for (const enemy of enemies) enemy.effects?.remove({ id: "taunt", source: this.minion });
    }

    disengage(): void {
        if (this.cleaned || !this.minion.alive) return;
        this.minion.focus(null);
        this.minion.target = null;
        this.minion.provoker = null;
        // The next minion update resumes its normal defensive follow path.
    }

    clearBuff(): void {
        this.timer?.remove(false);
        this.timer = undefined;
        if (this.base) Object.assign(this.minion.stats, this.base);
        this.base = undefined;
    }

    private gone(): void {
        if (this.cleaned) return;
        this.cleanup();
        this.onGone();
    }

    cleanup(): void {
        if (this.cleaned) return;
        this.cleaned = true;
        this.clearBuff();
        this.clearTaunts();
        this.minion.off("minion:dead", this.gone, this);
        this.minion.off(GameObjects.Events.DESTROY, this.gone, this);
        this.events.off(Scenes.Events.SHUTDOWN, this.cleanup, this);
    }
}

export default RangerPet;
