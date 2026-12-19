import type { SpellValues } from "./shared";

const GraniteSigil = {
    duration: 8,
    durationKind: "effect",
    durationBoon: true,
    modifiers: { defence: 500 },
    slow: 0.15,
    shieldGainMultiplier: 1.2,
} satisfies SpellValues;

export default GraniteSigil;
