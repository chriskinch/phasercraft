// Whether TownScene is running with the player in it. The store's
// `currentArea` starts as "town" before any character exists, so the goals
// test seam (`window.__progressionLab.inTown`, #1155) reads this instead.
let townReady = false;

export const isTownReady = (): boolean => townReady;

export function setTownReady(ready: boolean): void {
    townReady = ready;
}
