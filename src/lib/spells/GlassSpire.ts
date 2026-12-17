import { magic } from "./shared";
import type { SpellValues } from "./shared";

// Provisional payload for #729; confirm alongside the issue's balance budget.
const GlassSpire = {
    damage: magic(20),
    lifespan: 8,
    range: 250,
    interval: 1,
    rootedMultiplier: 1.2,
} satisfies SpellValues;

export default GlassSpire;
