import { magic } from "./shared";
import type { SpellValues } from "./shared";

const Frostbolt = {
    damage: magic(35),
    duration: 7,
    durationKind: "effect",
    durationCC: "slow",
    modifiers: { speed: (bs: number) => -bs * 0.5 },
} satisfies SpellValues;

export default Frostbolt;
