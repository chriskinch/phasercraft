import { physical } from "./shared";
import type { SpellValues } from "./shared";

const Whirlwind = { damage: physical(32), cap: 5 } satisfies SpellValues;

export default Whirlwind;
