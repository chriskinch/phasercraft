import { log } from "console";
import Enemy from "./Enemy";
import { EnemyOptions } from "@/types/game";
import type { EnemyType } from "@/types/game";
import { minibossId } from "@/lib/bestiary";

// How much bigger than its base creature a miniboss is drawn. The spawner sizes
// the miniboss's footprint by it too, so a miniboss never spawns half into a tree.
export const MINIBOSS_SCALE = 3;

class Miniboss extends Enemy {
    override get cc_duration_mult(): number {
        return 0.5;
    }

    override get boss(): boolean {
        return true;
    }

    constructor(config: EnemyOptions) {
        super(config);

        this.setScale(MINIBOSS_SCALE);
    }

    // Its own bestiary entry, not its species' (#636).
    bestiaryId(): string {
        return minibossId(this.key as EnemyType);
    }
}

export default Miniboss;
