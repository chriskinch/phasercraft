import { physical } from "./shared";
import type { SpellValues } from "./shared";

const AimedShot = { damage: physical(100), castTime: 1.25 } satisfies SpellValues;

export default AimedShot;
