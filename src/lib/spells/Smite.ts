import { magic, healing } from "./shared";
import type { SpellValues } from "./shared";

const Smite = { damage: magic(30), healing: healing(15) } satisfies SpellValues;

export default Smite;
