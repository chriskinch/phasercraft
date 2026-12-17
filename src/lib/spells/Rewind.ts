import type { SpellValues } from "./shared";

const Rewind = {
    window: 4,
    maxHealthBonus: 0.25,
    damageBuff: 0.05,
    duration: 6,
    durationKind: "effect",
    durationBoon: true,
} satisfies SpellValues;

export default Rewind;
