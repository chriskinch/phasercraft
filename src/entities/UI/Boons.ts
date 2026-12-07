import type { Scene } from "phaser";
import Effects from "@entities/Effects/Effects";
import mapStateToData from "@helpers/mapStateToData";
import store from "@store";
import { setPlayerBoons, setStats } from "@store/gameReducer";
import type { PlayerStats } from "@/types/game";
import type { EffectValue, StatusEffect } from "./StatusEffects";
import type Player from "@entities/Player/Player";
import { PASSIVE_INPUT_PATHS, withPassiveStats } from "@/lib/passives";
import { withLevelStats } from "@/lib/levelStats";

/**
 * Live stat deltas of `boon`: each reads the spell's current value (a level
 * change or a growing bonus, e.g. Granite Sigil, shows on the next recompute).
 */
const liveStats = (boon: StatusEffect): Record<string, EffectValue> =>
    Object.fromEntries(
        Object.keys(boon.value).map((key) => [
            key,
            (base: number) => {
                const value = boon.value[key];
                if (value === undefined) return 0;
                return typeof value === "function" ? value(base) : value;
            },
        ])
    );

/**
 * The player's self-buff spells (boons) over the unified Effects engine
 * (#639): one `boon` effect per spell (its source), so a recast refreshes it.
 * Redux `game.stats` is the derived mirror: base stats plus every active
 * boon's deltas, then the active passives' % of that total
 * (docs/specs/passives.md), recomputed on every change: when base stats
 * change (equipment) while a boon is up, and live when a passive is learned
 * or swapped, or a loadout / ascension change (in)activates one.
 */
class Boons {
    public readonly effects: Effects;
    private sustainStopped = false;
    private hotRefreshers?: Set<() => void>;
    private subscriptions: (() => void)[] = [];

    constructor(
        public scene: Scene,
        public entity: Player
    ) {
        this.effects = new Effects(scene.time, () => this.calculate());
        this.subscriptions.push(
            mapStateToData(
                "base_stats",
                () => {
                    // With no boon up, the reducer has already re-derived game.stats.
                    if (this.effects.some({ id: "boon" })) this.calculate();
                },
                { init: false }
            )
        );
        // A level change re-derives stats in the reducer (level gains) without boons.
        this.subscriptions.push(
            mapStateToData(
                "level.currentLevel",
                () => {
                    if (this.effects.some({ id: "boon" })) this.calculate();
                },
                { init: false }
            )
        );
        // Same path as the mid-run loadout / level change (Player.watchLoadout).
        for (const path of PASSIVE_INPUT_PATHS) {
            this.subscriptions.push(mapStateToData(path, () => this.calculate(), { init: false }));
        }
        // A run starts with the stored passives applied, before any change.
        this.calculate();
    }

    addEffect(boon: StatusEffect): void {
        this.effects.apply({
            id: "boon",
            source: boon,
            durationMs: boon.duration * 1000,
            stats: liveStats(boon),
            onRefresh: () => boon.refreshDuration?.(),
        });
    }

    contains(boon: StatusEffect): boolean {
        return this.effects.has("boon", boon);
    }

    /** Adds `ms` to `boon`'s remaining time (the HUD mirror follows). */
    extendEffect(boon: StatusEffect, ms: number): void {
        this.effects.extend({ id: "boon", source: boon }, ms);
    }

    /** Ends `boon` now (its expiry released). Idempotent. */
    removeEffect(boon: StatusEffect): void {
        this.effects.remove({ id: "boon", source: boon });
    }

    /** The active boon spells. */
    getChildren(): StatusEffect[] {
        return this.effects.list({ id: "boon" }).map(({ source }) => source as StatusEffect);
    }

    registerHot(refresh: () => void): () => void {
        if (this.sustainStopped) return () => {};
        const callbacks = (this.hotRefreshers ??= new Set());
        callbacks.add(refresh);
        return () => {
            callbacks.delete(refresh);
        };
    }

    /** Restarts every active boon (and registered HoT) at its full duration. */
    refreshActive(): void {
        if (this.sustainStopped) return;
        this.effects.refresh({ id: "boon" });
        for (const refresh of [...(this.hotRefreshers ?? [])]) refresh();
    }

    get healingReceivedMultiplier(): number {
        return this.sustainMultiplier("healingReceivedMultiplier");
    }

    get shieldGainMultiplier(): number {
        return this.sustainMultiplier("shieldGainMultiplier");
    }

    /**
     * Re-derives `game.stats`: base stats plus the active boons' deltas, then
     * the active passives (% of that total; crit chance in points).
     */
    calculate(): void {
        const game = store.getState().game;
        const base = game.base_stats;
        const stats: Record<string, unknown> = { ...base };
        const deltas = this.effects.deltas(base as unknown as Record<string, number>);
        for (const [key, delta] of Object.entries(deltas)) {
            stats[key] = (stats[key] as number) + delta;
        }
        const leveled = withLevelStats(
            stats as unknown as PlayerStats,
            game.level?.currentLevel ?? 1
        );
        store.dispatch(setStats(withPassiveStats(leveled, game)));
        this.mirror();
    }

    /** The HUD mirror (game.playerBoons): each active boon's spell icon and expiry. */
    private mirror(): void {
        const now = this.scene.time.now;
        const boons = this.effects
            .timed({ id: "boon" })
            .flatMap(({ source, durationMs, remainingMs }) => {
                const icon = (source as StatusEffect).icon_name;
                return icon ? [{ icon, durationMs, expiresAt: now + remainingMs }] : [];
            });
        if (boons.length || store.getState().game.playerBoons.length)
            store.dispatch(setPlayerBoons(boons));
    }

    cleanup(): void {
        this.sustainStopped = true;
        this.hotRefreshers?.clear();
        for (const unsubscribe of this.subscriptions.splice(0)) unsubscribe();
        this.effects.cleanup();
        if (store.getState().game.playerBoons.length) store.dispatch(setPlayerBoons([]));
    }

    private sustainMultiplier(key: "healingReceivedMultiplier" | "shieldGainMultiplier"): number {
        if (this.sustainStopped) return 1;
        return this.getChildren().reduce((multiplier, boon) => multiplier * (boon[key] ?? 1), 1);
    }
}

export default Boons;
