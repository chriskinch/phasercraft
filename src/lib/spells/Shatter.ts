import { magic } from "./shared";
import type { SpellValues } from "./shared";

const Shatter = { damage: magic(40), bonus: 0.5 } satisfies SpellValues;

export default Shatter;
