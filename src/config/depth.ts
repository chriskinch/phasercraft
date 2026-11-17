// Keep world drops/effects below the HUD, including objects spawned after it.
export type DepthGroup = Record<"BASE" | "LOOT" | "UI" | "TOP", number>;

export const DEPTH_GROUP: DepthGroup = {
    BASE: 10,
    LOOT: 10000,
    UI: 90000,
    TOP: 99999,
};
