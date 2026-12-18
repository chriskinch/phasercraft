import { shield } from "./shared";
import type { SpellValues } from "./shared";

const ManaShield = { shield: shield(130) } satisfies SpellValues;

export default ManaShield;
