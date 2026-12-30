// Freeze AI (Combat lab, #1169): while on, every enemy holds still and makes
// no decisions (no chasing, wandering or attacks), as if stunned, so a fight can
// be set up and then let run. Read by Enemy.update each frame. Set from the
// Combat lab (Settings or window.__combatLab); off whenever God mode is.

let frozen = false;

export function isAIFrozen(): boolean {
    return frozen;
}

export function setAIFrozen(on: boolean): void {
    frozen = on;
}
