import { magic } from "./shared";
import type { SpellValues } from "./shared";

const SiphonSoul = {
    damage: { ...magic(20), reducer: (value: number) => value / 10 },
    duration: 5,
    durationKind: "channel",
    interval: 0.15,
} satisfies SpellValues;

export default SiphonSoul;
