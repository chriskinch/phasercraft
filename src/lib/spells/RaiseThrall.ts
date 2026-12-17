import type { SpellValues } from "./shared";

// Thrall: attack power = `damageShare` of magic power, health = `healthShare`
// of max health (both snapshotted at cast). Its aura pulses every `interval`
// s on enemies within `radius`, each effect lasting `auraDuration` s.
const RaiseThrall = {
    lifespan: 120,
    damageShare: 0.6,
    healthShare: 2,
    radius: 80,
    interval: 1,
    auraDuration: 3,
    slow: 0.15,
    weaken: 0.1,
} satisfies SpellValues;

export default RaiseThrall;
