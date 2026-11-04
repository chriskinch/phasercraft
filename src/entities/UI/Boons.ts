import { restartEffectTimer } from "./restartEffectTimer";
import StatusEffects, { StatusEffect } from "./StatusEffects";
import store from "@store";
import { setStats, updateStats } from "@store/gameReducer";
import type Player from "@entities/Player/Player";

class Boons extends StatusEffects<Player> {
    private sustainStopped = false;
    private hotRefreshers?: Set<() => void>;

    registerHot(refresh: () => void): () => void {
        if (this.sustainStopped) return () => {};
        const callbacks = (this.hotRefreshers ??= new Set());
        callbacks.add(refresh);
        return () => {
            callbacks.delete(refresh);
        };
    }

    refreshActive(): void {
        if (this.sustainStopped) return;
        for (const boon of this.getChildren() as StatusEffect[]) {
            restartEffectTimer(this.timers[boon.name]);
            boon.refreshDuration?.();
        }
        for (const refresh of [...(this.hotRefreshers ?? [])]) refresh();
    }

    get healingReceivedMultiplier(): number {
        return this.sustainMultiplier("healingReceivedMultiplier");
    }

    get shieldGainMultiplier(): number {
        return this.sustainMultiplier("shieldGainMultiplier");
    }

    private sustainMultiplier(key: "healingReceivedMultiplier" | "shieldGainMultiplier"): number {
        if (this.sustainStopped) return 1;
        return (this.getChildren() as StatusEffect[]).reduce(
            (multiplier, boon) => multiplier * (boon[key] ?? 1),
            1
        );
    }

    addEffect(boon: StatusEffect): void {
        super.addEffect(boon);
    }

    calculate(boons: StatusEffect[]): void {
        // Always start from base_stats when calculating boons.
        store.dispatch(setStats(store.getState().game.base_stats));
        boons.forEach((boon) => {
            return store.dispatch(
                updateStats(this.resolveStats(boon.value, store.getState().game.base_stats))
            );
        });
    }

    cleanup(): void {
        this.sustainStopped = true;
        this.hotRefreshers?.clear();
        super.cleanup();
    }
}

export default Boons;
