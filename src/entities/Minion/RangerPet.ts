import { GameObjects, Scenes } from "phaser";
import type { Events, Time } from "phaser";
import { BESTIARY_SPRITE_SCALE } from "@/config/creatureSize";
import type { PlayerStats } from "@/types/game";
import type Enemy from "@entities/Enemy/Enemy";
import type Minion from "./Minion";
import { PASS_THROUGH_COMBATANTS_TAG, type MinionSummon } from "./Allies";

export const RANGER_PET_TINT = 0x66ff99;

// Allies owns spawning, cap enforcement, physics and the creature lifecycle.
export function rangerPetDefinition(stats: PlayerStats, share: number): MinionSummon {
    return {
        source: "SummonBeast",
        key: "boar",
        cap: 1,
        duration: null,
        mode: "defend",
        tags: [PASS_THROUGH_COMBATANTS_TAG],
        combat_type: "melee",
        sprite_scale: BESTIARY_SPRITE_SCALE,
        stats: {
            attack_power: (stats.attack_power ?? 0) * share,
            health_max: (stats.health_max ?? 0) * 2,
            health_regen_rate: stats.health_regen_rate ?? 1,
            health_regen_value: (stats.health_regen_value ?? 0) * 2,
            attack_speed: stats.attack_speed ?? 1,
            speed: 110,
            range: 40,
        },
    };
}

// Pet-specific command/buff ownership around the existing Minion entity.
class RangerPet {
    public timer?: Time.TimerEvent;
    private base?: Pick<Minion["stats"], "attack_power" | "attack_speed">;
    private events: Events.EventEmitter;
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
        this.minion.off("minion:dead", this.gone, this);
        this.minion.off(GameObjects.Events.DESTROY, this.gone, this);
        this.events.off(Scenes.Events.SHUTDOWN, this.cleanup, this);
    }
}

export default RangerPet;
