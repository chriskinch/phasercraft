import { GameObjects, Math as PhaserMath, Scenes } from "phaser";
import type { Events, Scene, Time } from "phaser";
import { SPELL_VALUES } from "@/lib/spellValues";
import type { PlayerStats } from "@/types/game";
import type Enemy from "@entities/Enemy/Enemy";
import type { EffectValue } from "@entities/UI/StatusEffects";
import type { GameSceneLike } from "@/types/scene";
import type Minion from "./Minion";
import type { MinionSummon } from "./Allies";

export const THRALL_SOURCE = "RaiseThrall";
export const THRALL_TINT = 0x99ccff;

// Allies owns spawning, the cap (1: a recast replaces the old thrall) and the
// creature lifecycle. `power`/`health` are the spell's level factors.
export function thrallDefinition(stats: PlayerStats, power: number, health: number): MinionSummon {
    const values = SPELL_VALUES.RaiseThrall;
    return {
        source: THRALL_SOURCE,
        key: "skeleton",
        cap: 1,
        duration: values.lifespan,
        tags: ["undead"],
        combat_type: "melee",
        stats: {
            attack_power: (stats.magic_power ?? 0) * values.damageShare * power,
            health_max: (stats.health_max ?? 0) * values.healthShare * health,
            health_regen_rate: stats.health_regen_rate ?? 1,
            health_regen_value: (stats.health_regen_value ?? 0) * values.healthShare,
            attack_speed: stats.attack_speed ?? 1,
            speed: stats.speed ?? 60,
            range: 40,
        },
    };
}

/**
 * The thrall's aura: every `interval` s, each enemy within `radius` of it
 * gets a slow and a weaken lasting `auraDuration` s. One instance of each per
 * enemy, so a later pulse only refreshes the duration (no stacking).
 * Owns the pulse timer (no visual: the tint is the only cue); released when the thrall
 * goes (dead, expired, replaced, destroyed) or the scene shuts down.
 */
class ThrallAura {
    public timer?: Time.TimerEvent;
    public readonly slow: Record<string, EffectValue>;
    public readonly weaken: Record<string, EffectValue>;
    private readonly durationMs: number;
    private scene: Scene;
    private events: Events.EventEmitter;
    private cleaned = false;

    constructor(public readonly minion: Minion) {
        const values = SPELL_VALUES.RaiseThrall;
        this.scene = minion.scene;
        this.events = minion.scene.events;
        this.durationMs = values.auraDuration * 1000;
        this.slow = { speed: (base: number) => -base * values.slow };
        // Enemies have one `damage` stat for every hit (see Enfeeble).
        this.weaken = { damage: (base: number) => -base * values.weaken };
        minion.monster.setTint(THRALL_TINT);

        this.timer = this.scene.time.addEvent({
            delay: values.interval * 1000,
            loop: true,
            callback: this.pulse,
            callbackScope: this,
        });
        minion.once("minion:dead", this.cleanup, this);
        minion.once(GameObjects.Events.DESTROY, this.cleanup, this);
        this.events.once(Scenes.Events.SHUTDOWN, this.cleanup, this);
    }

    /** Applies (or refreshes) the aura on every living enemy in range. */
    pulse(): void {
        if (this.cleaned || !this.minion.alive) return;
        const group = (this.scene as GameSceneLike).enemies;
        if (!group) return;
        const radius = SPELL_VALUES.RaiseThrall.radius;
        (group.getChildren() as Enemy[]).forEach((enemy) => {
            if (!enemy.alive || !enemy.effects) return;
            if (
                PhaserMath.Distance.Between(this.minion.x, this.minion.y, enemy.x, enemy.y) > radius
            )
                return;
            const { durationMs } = this;
            enemy.effects.apply({ id: "thrall-slow", source: this, durationMs, stats: this.slow });
            enemy.effects.apply({
                id: "thrall-weaken",
                source: this,
                durationMs,
                stats: this.weaken,
            });
        });
    }

    cleanup(): void {
        if (this.cleaned) return;
        this.cleaned = true;
        this.timer?.remove(false);
        this.timer = undefined;
        this.minion.off("minion:dead", this.cleanup, this);
        this.minion.off(GameObjects.Events.DESTROY, this.cleanup, this);
        this.events.off(Scenes.Events.SHUTDOWN, this.cleanup, this);
        // Effects already applied run out on their own (auraDuration).
    }
}

export default ThrallAura;
