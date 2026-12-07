// Armory restock cost (maintainer, 2026-12-07): each restock costs more than the
// last, and the price falls back to the base once RESET_MS has passed since the
// first restock of the current run of them. Placeholder balance — tune with the
// progression model (docs/progression.md).

export const ARMORY_RESTOCK_BASE_COST = 50;
export const ARMORY_RESTOCK_GROWTH = 2;
export const ARMORY_RESTOCK_RESET_MS = 30 * 60 * 1000;

export interface ArmoryRestockState {
    // Restocks paid for since `since` (ms since epoch).
    count: number;
    since: number;
}

export const freshArmoryRestock = (): ArmoryRestockState => ({ count: 0, since: 0 });

/** The restock state at `now`: back to fresh once the reset period has passed. */
export const currentRestock = (state: ArmoryRestockState, now: number): ArmoryRestockState =>
    state.count > 0 && now - state.since < ARMORY_RESTOCK_RESET_MS ? state : freshArmoryRestock();

/** Coins the next restock costs at `now`. */
export const restockCost = (state: ArmoryRestockState, now: number): number =>
    Math.round(
        ARMORY_RESTOCK_BASE_COST * ARMORY_RESTOCK_GROWTH ** currentRestock(state, now).count
    );

/** The state after paying for a restock at `now`. */
export const afterRestock = (state: ArmoryRestockState, now: number): ArmoryRestockState => {
    const current = currentRestock(state, now);
    return { count: current.count + 1, since: current.count ? current.since : now };
};

/** Ms until the price resets at `now`, or 0 when it is already at the base. */
export const restockResetIn = (state: ArmoryRestockState, now: number): number => {
    const current = currentRestock(state, now);
    return current.count ? Math.max(0, current.since + ARMORY_RESTOCK_RESET_MS - now) : 0;
};

/** A saved value, or fresh when missing or malformed (saves before this field). */
export const migrateArmoryRestock = (saved: unknown): ArmoryRestockState => {
    const s = saved as Partial<ArmoryRestockState> | null | undefined;
    return typeof s?.count === "number" &&
        typeof s.since === "number" &&
        Number.isFinite(s.count) &&
        Number.isFinite(s.since) &&
        s.count >= 0
        ? { count: Math.floor(s.count), since: s.since }
        : freshArmoryRestock();
};
