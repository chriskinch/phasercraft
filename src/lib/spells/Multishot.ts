import { physical } from "./shared";
import type { SpellValues } from "./shared";

const Multishot = { damage: physical(30), cap: 3 } satisfies SpellValues;

export default Multishot;
