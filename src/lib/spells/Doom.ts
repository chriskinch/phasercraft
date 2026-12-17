import { magic } from "./shared";
import type { SpellValues } from "./shared";

const Doom = { damage: magic(180), duration: 6, durationKind: "delayed" } satisfies SpellValues;

export default Doom;
