import type { SpellValues } from "./shared";

// Restores `resourcePerSecond` in a tick every `interval` s while the channel lasts.
const Invocation = {
    duration: 5,
    durationKind: "effect",
    durationBoon: true,
    durationTick: 0.5,
    interval: 0.5,
    resourcePerSecond: { rage: 10, mana: 40, energy: 8 },
} satisfies SpellValues;

export default Invocation;
