import StatusEffects from "./StatusEffects";
import store from "@store";
import { setPlayerDebuffs } from "@store/gameReducer";
import { resolveDebuff } from "./debuffs";
import type { ActiveDebuff, DebuffDef, DebuffKind, DebuffRequest, DotTick } from "./debuffs";
import type Player from "@entities/Player/Player";

type StatRecord = Record<string, number | string | undefined>;

interface ActiveEntry {
    def: DebuffDef;
    expiresAt: number;
}

const tickKey = (kind: DebuffKind) => `${kind}:tick`;

/**
 * Player debuffs (#624): data-defined effects (see DEBUFF_DEFS) on the shared
 * StatusEffects base. One entry per kind — reapplying refreshes duration and
 * values rather than stacking. Stat deltas are resolved on read (modify()), so
 * they never touch the stored stats and revert exactly on expiry. DoT ticks hit
 * the player through Player.takeDamage. Redux only gets a read-only mirror
 * (game.playerDebuffs) for the HUD.
 *
 * Timers live on the inherited `timers` map (keys `kind` and `kind:tick`) on
 * scene.time, so they pause with the scene and the base cleanup() removes them.
 */
class PlayerBanes extends StatusEffects<Player> {
    public effects: Map<DebuffKind, ActiveEntry> = new Map();

    apply(request: DebuffRequest): void {
        const def = resolveDebuff(request);
        if (!(def.durationMs > 0)) return;
        const { kind } = def;
        this.clearTimers(kind);

        // The tick timer is added before the expiry timer so that, when the
        // last tick lands on the expiry frame, the clock fires it first.
        const { tick } = def;
        const ticks =
            tick && tick.intervalMs > 0 ? Math.floor(def.durationMs / tick.intervalMs) : 0;
        if (tick && ticks > 0) {
            this.timers[tickKey(kind)] = this.scene.time.addEvent({
                delay: tick.intervalMs,
                repeat: ticks - 1,
                callback: this.tick,
                callbackScope: this,
                args: [tick],
            });
        }
        this.timers[kind] = this.scene.time.addEvent({
            delay: def.durationMs,
            callback: this.expire,
            callbackScope: this,
            args: [kind],
        });

        this.effects.set(kind, { def, expiresAt: this.scene.time.now + def.durationMs });
        this.changed(def);
    }

    has(kind: DebuffKind): boolean {
        return this.effects.has(kind);
    }

    expire(kind: DebuffKind): void {
        const entry = this.effects.get(kind);
        this.clearTimers(kind);
        if (!entry) return;
        this.effects.delete(kind);
        this.changed(entry.def);
    }

    tick(tick: DotTick): void {
        if (!this.entity.alive) return;
        this.entity.takeDamage(tick.damage, tick.type);
    }

    /** `stats` with every active debuff's deltas applied (floored at 0). */
    modify<T extends StatRecord>(stats: T): T {
        if (this.effects.size === 0) return stats;
        const deltas: Record<string, number> = {};
        this.effects.forEach(({ def }) => {
            if (!def.stats) return;
            Object.entries(def.stats).forEach(([key, value]) => {
                if (typeof stats[key] !== "number") return;
                const [delta] = Object.values(this.resolveStats({ [key]: value }, stats));
                deltas[key] = (deltas[key] ?? 0) + delta;
            });
        });
        const modified: StatRecord = { ...stats };
        Object.entries(deltas).forEach(([key, delta]) => {
            modified[key] = Math.max(0, (stats[key] as number) + delta);
        });
        return modified as T;
    }

    // Recompute step: debuff stat deltas are resolved on read, so all that is
    // left to refresh is the Redux mirror.
    calculate(): void {
        const debuffs: ActiveDebuff[] = [...this.effects.values()].map(({ def, expiresAt }) => ({
            kind: def.kind,
            durationMs: def.durationMs,
            expiresAt,
        }));
        store.dispatch(setPlayerDebuffs(debuffs));
    }

    // Idempotent: timers removed by the base, effects and mirror cleared.
    cleanup(): void {
        super.cleanup();
        this.effects.clear();
        store.dispatch(setPlayerDebuffs([]));
    }

    private changed(def: DebuffDef): void {
        this.calculate();
        // Velocity is set when a move starts; re-issue it at the new speed.
        if (def.stats && "speed" in def.stats) this.entity.refreshSpeed();
    }

    private clearTimers(kind: DebuffKind): void {
        [kind, tickKey(kind)].forEach((key) => {
            this.timers[key]?.remove();
            delete this.timers[key];
        });
    }
}

export default PlayerBanes;
