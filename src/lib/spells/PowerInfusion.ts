import type { SpellValues } from "./shared";

const PowerInfusion = {
    duration: 15,
    durationKind: "effect",
    durationBoon: true,
    durationTick: 1,
    interval: 1,
    resourcePerSecond: { rage: 1, mana: 2, energy: 1 },
    modifiers: {
        critical_chance: 10,
        attack_power: (bs: number) => bs * 0.2,
        magic_power: (bs: number) => bs * 0.2,
        speed: (bs: number) => bs * 0.1,
    },
} satisfies SpellValues;

export default PowerInfusion;
