import { physical } from "./shared";
import type { SpellValues } from "./shared";

// Keep the opening hit; add an equal base budget as attack-power-scaled bleed.
const SnareTrap = {
    damage: 20,
    bleed: physical(20),
    duration: 6,
    durationKind: "effect",
    durationCC: "root",
    lifespan: 20,
} satisfies SpellValues;

export default SnareTrap;
