import { magic } from "./shared";
import type { SpellValues } from "./shared";

const SecondDawn = {
    duration: 10,
    durationKind: "effect",
    durationBoon: true,
    heal_pct: 0.3,
    healingPerMagicPower: 0.5,
    damage: magic(20),
    radius: 60,
} satisfies SpellValues;

export default SecondDawn;
