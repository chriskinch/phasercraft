import { physical } from "./shared";
import type { SpellValues } from "./shared";

const BattleStomp = {
    damage: physical(19),
    cap: 5,
    duration: 1.5,
    durationKind: "effect",
} satisfies SpellValues;

export default BattleStomp;
