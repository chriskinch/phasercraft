import { magic, healing } from "./shared";
import type { SpellValues } from "./shared";

// hit: fixed by level, never crits; hot: per rooted enemy, per tick, scaled by `power`.
const Entangle = {
    hit: magic(10),
    hot: healing(3),
    duration: 3,
    durationKind: "effect",
    radius: 90,
    cap: 5,
    hotTicks: 4,
    hotInterval: 1,
} satisfies SpellValues;

export default Entangle;
