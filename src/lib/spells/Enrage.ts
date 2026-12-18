import type { SpellValues } from "./shared";

const Enrage = {
    duration: 5,
    durationKind: "effect",
    durationBoon: true,
    modifiers: {
        critical_chance: 10,
        attack_power: (bs: number) => bs * 0.2,
        health_regen_value: (bs: number) => bs,
        health_regen_rate: -0.25,
    },
} satisfies SpellValues;

export default Enrage;
