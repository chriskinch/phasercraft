import type { EffectValue } from "@entities/UI/StatusEffects";

export type StatRecord = Record<string, number | string | undefined>;
export type StatModifiers = Record<string, EffectValue>;

// Functions remain runtime-only, never in Redux or saves. PlayerBanes publishes
// before updating its existing Redux mirror, which notifies React on apply,
// refresh, expiry and cleanup. Stat changes resolve this snapshot anew.
let playerBaneModifiers: readonly StatModifiers[] = [];
export const publishPlayerBaneModifiers = (modifiers: readonly StatModifiers[]): void => {
    playerBaneModifiers = modifiers;
};
export const currentPlayerBaneModifiers = (): readonly StatModifiers[] => playerBaneModifiers;

export function modifyBaneStats<T extends StatRecord>(
    stats: T,
    effects: readonly StatModifiers[]
): T {
    if (effects.length === 0) return stats;
    const deltas: Record<string, number> = {};
    for (const effect of effects) {
        for (const [key, value] of Object.entries(effect)) {
            const stat = stats[key];
            if (typeof stat !== "number") continue;
            const delta = typeof value === "function" ? value(stat) : value;
            deltas[key] = (deltas[key] ?? 0) + delta;
        }
    }
    const modified: StatRecord = { ...stats };
    for (const [key, delta] of Object.entries(deltas)) {
        modified[key] = Math.max(0, (stats[key] as number) + delta);
    }
    return modified as T;
}
