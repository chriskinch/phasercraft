import { magic, healing } from "./shared";
import type { SpellValues } from "./shared";

const Consecration = {
    damage: magic(3),
    healing: healing(5),
    damageMultiplier: 0.5,
    lifespan: 15,
    interval: 1,
} satisfies SpellValues;

export default Consecration;
