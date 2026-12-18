import { magic } from "./shared";
import type { SpellValues } from "./shared";

const Eruption = {
    damage: magic(60),
    burn: 5,
    burnDuration: 2,
    radius: 80,
    telegraph: 1.5,
    cap: 5,
    controlledMultiplier: 1.25,
} satisfies SpellValues;

export default Eruption;
