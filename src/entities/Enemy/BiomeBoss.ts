import Enemy from "./Enemy";
import { bossPhase } from "@/lib/biomeBoss";
import type { EnemyOptions } from "@/types/game";

/** Emitted on the scene when a biome boss enters a new phase: (boss, phase). */
export const BOSS_PHASE = "boss:phase";

// A biome boss (#1156): its biome's own species, waiting in its arena at a
// fixed level. CC-resistant like a miniboss. Its fight phase follows its
// health (bossPhase); each change is announced on the scene as BOSS_PHASE, the
// hook the combat epic's phase moves and adds (#1177) hang off. Its loot is
// BossArena's to roll, so the drops can be recorded: dropLoot is a no-op here.
class BiomeBoss extends Enemy {
    private last_phase: 1 | 2 | 3 = 1;

    override get cc_duration_mult(): number {
        return 0.5;
    }

    override get boss(): boolean {
        return true;
    }

    constructor(config: EnemyOptions) {
        super(config);
    }

    /** Health left, 0–1. */
    get healthFraction(): number {
        const max = this.stats.health_max;
        return max > 0 ? Math.max(0, this.health.getValue()) / max : 0;
    }

    /** The fight phase, 1–3, by health. */
    get phase(): 1 | 2 | 3 {
        return bossPhase(this.healthFraction);
    }

    override update(time: number, delta: number): void {
        super.update(time, delta);
        if (!this.alive) return;
        const phase = this.phase;
        if (phase !== this.last_phase) {
            this.last_phase = phase;
            this.scene.events.emit(BOSS_PHASE, this, phase);
        }
    }

    /** Sets health to `fraction` (0–1) of its max, as the Combat lab's phase tools do. */
    setHealthFraction(fraction: number): void {
        const clamped = Math.min(1, Math.max(0, fraction));
        this.health.setValue(Math.round(this.stats.health_max * clamped));
    }

    override dropLoot(): void {
        // BossArena rolls and spills the boss's loot (rollBossLoot).
    }
}

export default BiomeBoss;
