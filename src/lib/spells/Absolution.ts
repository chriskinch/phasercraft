import { magic, healing } from "./shared";
import type { SpellValues } from "./shared";

// healing: 1.2x a Heal at L1, +25% per kind of bane cleared; damage ~1.33x a Fireball.
const Absolution = {
    healing: healing(180),
    damage: magic(60),
    radius: 100,
    cap: 5,
    baneBonus: 0.25,
} satisfies SpellValues;

export default Absolution;
