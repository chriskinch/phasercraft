import type { SpellValues } from "./shared";

const BloodFurnace = {
    duration: 5,
    durationKind: "effect",
    durationTick: 0.5,
    interval: 0.5,
    hpPerTick: 18,
    manaPerTick: 18,
    resourcePerTick: { rage: 7.5, mana: 18, energy: 4 },
} satisfies SpellValues;

export default BloodFurnace;
