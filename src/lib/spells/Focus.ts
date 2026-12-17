import type { SpellValues } from "./shared";

const Focus = {
    duration: 6,
    durationKind: "effect",
    durationBoon: true,
    modifiers: { critical_chance: 15, attack_speed: (bs: number) => bs * -0.25 },
} satisfies SpellValues;

export default Focus;
