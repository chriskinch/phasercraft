import { healing } from "./shared";
import type { SpellValues } from "./shared";

const Heal = { healing: healing(150) } satisfies SpellValues;

export default Heal;
