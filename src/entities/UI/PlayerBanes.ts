import { publishPlayerBaneModifiers } from "@/lib/playerBaneStats";
import TimedBanes from "./TimedBanes";
import store from "@store";
import { setPlayerBanes } from "@store/gameReducer";
import { BANE_KINDS } from "./baneDefs";
import type { ActiveBane, BaneDef, BaneKind } from "./baneDefs";
import type Player from "@entities/Player/Player";

/**
 * Player banes (#624): TimedBanes on the player. DoT ticks hit the player
 * through Player.takeDamage. Redux only gets a read-only mirror
 * (game.playerBanes) for the HUD, refreshed on every change.
 */
class PlayerBanes extends TimedBanes<Player> {
    // Recompute step: bane stat deltas are resolved on read, so all that is
    // left to refresh is the Redux mirror.
    calculate(): void {
        const speed = this.hasOwnedSlows() ? (this.entity.stats.speed ?? 0) : 0;
        const banes: ActiveBane[] = this.mirroredEffects(speed).map(({ def, expiresAt }) => ({
            kind: def.kind,
            durationMs: def.durationMs,
            expiresAt,
        }));
        publishPlayerBaneModifiers(this.statModifiers());
        store.dispatch(setPlayerBanes(banes));
    }

    // Idempotent: timers removed by the base, effects and mirror cleared.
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
        super.cleanup();
        this.calculate();
        this.entity.refreshSpeed();
    }

    /** Raw speed changes can swap the strongest flat/percentage owned slow. */
    refreshStats(): void {
        if (!this.hasOwnedSlows()) return;
        this.calculate();
        this.entity.refreshSpeed();
    }

    protected changed(def: BaneDef): void {
        this.calculate();
        // Velocity is set when a move starts; re-issue it at the new speed.
        if ((def.stats && "speed" in def.stats) || (def.kind === "slow" && this.hasOwnedSlows()))
            this.entity.refreshSpeed();
    }
}

export default PlayerBanes;
