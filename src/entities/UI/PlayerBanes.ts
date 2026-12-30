import { publishPlayerBaneModifiers } from "@/lib/playerBaneStats";
import TimedBanes from "./TimedBanes";
import store from "@store";
import { setPlayerBanes } from "@store/gameReducer";
import { BANE_KINDS } from "./baneDefs";
import type { ActiveBane, BaneKind } from "./baneDefs";
import type Player from "@entities/Player/Player";

/**
 * Player banes (#624): TimedBanes on the player. DoT ticks hit the player
 * through Player.takeDamage. Redux only gets a read-only mirror
 * (game.playerBanes) for the HUD, refreshed on every change.
 */
class PlayerBanes extends TimedBanes<Player> {
    // The effective move speed last issued, to re-aim a move only when it changes.
    private lastSpeed: number | undefined;

    // Recompute step: bane stat deltas are resolved on read, so all that is
    // left to refresh is the Redux mirror.
    calculate(): void {
        const now = this.scene.time.now;
        const banes: ActiveBane[] = this.mirroredEffects(this.entity.stats.speed ?? 0)
            // Bleed has no HUD icon: its overlay (#1226) alone shows it.
            .filter(({ kind }) => (kind as string) !== "bleed")
            .map(({ kind, durationMs, remainingMs }) => ({
                kind,
                durationMs,
                expiresAt: now + remainingMs,
            }));
        publishPlayerBaneModifiers(this.statModifiers());
        store.dispatch(setPlayerBanes(banes));
    }

    // Idempotent: timers released, effects and mirror cleared.
    cleanup(): void {
        super.cleanup();
        publishPlayerBaneModifiers([]);
        store.dispatch(setPlayerBanes([]));
    }

    /** Distinct bane kinds on the player now, from any source (owned slows count as slow). */
    activeKinds(): BaneKind[] {
        return BANE_KINDS.filter((kind) => this.has(kind));
    }

    /**
     * Remove every bane: all timers released, stats reverted, mirror and move
     * speed refreshed. Idempotent. Unlike cleanup(), the player lives on.
     */
    clearAll(): void {
        if (!this.activeKinds().length) return;
        this.effects.remove();
    }

    /** Raw speed changes can swap the strongest flat/percentage slow. */
    refreshStats(): void {
        if (!this.has("slow")) return;
        this.changed();
    }

    protected changed(): void {
        this.calculate();
        this.entity.syncControl?.();
        this.entity.syncStatusOverlays?.();
        // Velocity is set when a move starts; re-issue it at the new speed.
        const speed = this.modify(this.entity.stats).speed;
        if (speed === (this.lastSpeed ?? this.entity.stats.speed)) return;
        this.lastSpeed = speed;
        this.entity.refreshSpeed();
    }
}

export default PlayerBanes;
