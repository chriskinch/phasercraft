import { healing } from "./shared";
import type { SpellValues } from "./shared";

const Faith = {
    healing: healing(20),
    duration: 10,
    durationKind: "effect",
    durationTick: 2,
    interval: 2,
} satisfies SpellValues;

export default Faith;
