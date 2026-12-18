import { physical } from "./shared";
import type { SpellValues } from "./shared";

const Charge = { damage: physical(20), duration: 1, durationKind: "effect" } satisfies SpellValues;

export default Charge;
