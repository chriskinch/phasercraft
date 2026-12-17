import { magic } from "./shared";
import type { SpellValues } from "./shared";

const Undertow = {
    damage: magic(20),
    radius: 120,
    duration: 3,
    durationKind: "effect",
    slow: 0.4,
    steamRadius: 60,
    pullMs: 400,
} satisfies SpellValues;

export default Undertow;
