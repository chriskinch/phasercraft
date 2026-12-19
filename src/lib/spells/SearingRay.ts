import { magic } from "./shared";
import type { SpellValues } from "./shared";

const SearingRay = {
    damage: magic(20),
    duration: 3,
    durationKind: "channel",
    interval: 0.5,
    maxLength: 230,
} satisfies SpellValues;

export default SearingRay;
