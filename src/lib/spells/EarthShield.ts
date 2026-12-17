import { magic } from "./shared";
import type { SpellValues } from "./shared";

const EarthShield = { damage: magic(10), lifespan: 20, capacity: 8 } satisfies SpellValues;

export default EarthShield;
