import { magic } from "./shared";
import type { SpellValues } from "./shared";

const Verdict = {
    damage: magic(120),
    duration: 1,
    durationKind: "effect",
    castTime: 0.75,
    weakenMultiplier: 1.3,
} satisfies SpellValues;

export default Verdict;
