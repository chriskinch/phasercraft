import { magic } from "./shared";
import type { SpellValues } from "./shared";

const Fireball = { damage: magic(45) } satisfies SpellValues;

export default Fireball;
