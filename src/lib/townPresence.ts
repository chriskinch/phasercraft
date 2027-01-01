// Whether TownScene is running with the player in it. The store's
// `currentArea` starts as "town" before any character exists, so the goals
// test seam (`window.__progressionLab.inTown`, #1155) reads this instead.
let townReady = false;

export const isTownReady = (): boolean => townReady;

export function setTownReady(ready: boolean): void {
    townReady = ready;
}

// TownScene's handle for the quest board's test seam (#1165): where a POI
// is and moving the player onto it, as walking there would. Null outside town.
export interface TownBridge {
    /** A POI's spot in world px, by its map name ("questboard", "entrance"...). */
    poiPosition(poi: string): { x: number; y: number } | null;
    /** Moves the player to a world point. */
    placePlayer(point: { x: number; y: number }): void;
}

let bridge: TownBridge | null = null;

export const townBridge = (): TownBridge | null => bridge;

export function setTownBridge(next: TownBridge | null): void {
    bridge = next;
}
