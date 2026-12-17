import type { SpellValues } from "./shared";

const Veilstep = {
    duration: 3,
    durationKind: "effect",
    durationBoon: true,
    minRange: 80,
    rearOffset: 30,
    baseDamageMultiplier: 1.5,
    damageBonusPerBane: 0.5,
    critPointsPerBane: 10,
} satisfies SpellValues;

export default Veilstep;
