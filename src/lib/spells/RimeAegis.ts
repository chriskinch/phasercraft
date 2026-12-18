import { shield } from "./shared";
import type { SpellValues } from "./shared";

// shield: its own pool, added on top of any shield already up (the health-based cap still
// applies) and spent first; `duration` is the ward and removes only what is left of its own
// pool. slow/attackSlow/slowDuration are the attacker chill (bosses halve it): attackSlow is
// a fixed, unscaled cut to the attacker's attack speed (interval x 1 / (1 - attackSlow)).
const RimeAegis = {
    shield: shield(160),
    duration: 10,
    durationKind: "effect",
    slow: 0.3,
    slowDuration: 4,
    attackSlow: 0.5,
} satisfies SpellValues;

export default RimeAegis;
