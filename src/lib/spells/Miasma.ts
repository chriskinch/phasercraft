import { ENEMY_DOT_DEFS } from "@entities/UI/baneDefs";
import type { SpellValues } from "./shared";

// Ground cloud. poisonPerTick: flat poison damage per second (scaled by level, no stat
// scaling) from one poison per enemy, refreshed while inside and kept `duration` s after
// leaving. dotBonus: extra damage every DoT deals to an enemy inside a cloud.
const Miasma = {
    poisonPerTick: 12,
    duration: 4,
    durationKind: "effect",
    durationTick: ENEMY_DOT_DEFS.poison.tick.intervalMs / 1000,
    lifespan: 6,
    radius: 90,
    interval: 0.5,
    dotBonus: 0.2,
} satisfies SpellValues;

export default Miasma;
