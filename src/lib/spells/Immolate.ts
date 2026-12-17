import { magic } from "./shared";
import type { SpellValues } from "./shared";

// damage: the small opening hit (scaled by `power`). burn: flat damage per tick (no stat
// scaling), scaled by `burnPerTick`; it ticks every `interval` s for `duration` s (scaled by
// `duration`), so 200 total at L1. The burn jumps once to the nearest enemy within `jumpRange`
// px when its target dies burning; a jumped burn never jumps again.
const Immolate = {
    damage: magic(20),
    burn: 20,
    duration: 5,
    durationKind: "effect",
    durationTick: 0.5,
    interval: 0.5,
    jumpRange: 150,
} satisfies SpellValues;

export default Immolate;
