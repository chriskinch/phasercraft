import type Boons from "./Boons";
import type { StatusEffect } from "./StatusEffects";

/** Test-only: a Set-like view of the active boon spells of a real Boons. */
export function boonView(boons: Boons) {
    return {
        get size() {
            return boons.getChildren().length;
        },
        get length() {
            return boons.getChildren().length;
        },
        has: (boon: StatusEffect) => boons.contains(boon),
        includes: (boon: StatusEffect) => boons.contains(boon),
        add: (boon: StatusEffect) => boons.addEffect(boon),
        delete: (boon: StatusEffect) => {
            const had = boons.contains(boon);
            boons.removeEffect(boon);
            return had;
        },
        [Symbol.iterator]: () => boons.getChildren()[Symbol.iterator](),
    };
}
