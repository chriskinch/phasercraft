import { magic } from "./shared";
import type { SpellValues } from "./shared";

// Each jump keeps `falloff` of the last hit.
const ForkedBolt = {
    damage: magic(60),
    jumps: 2,
    hopRange: 120,
    falloff: 0.8,
} satisfies SpellValues;

export default ForkedBolt;
