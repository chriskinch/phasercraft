import Enemy from "./Enemy";
import type { EnemyOptions } from "@/types/game";
import { roleOf } from "./roles/roles";

// A melee archetype. How it moves is its role's (#1174): skirmisher unless its
// species names another.
class Melee extends Enemy {
    constructor(config: EnemyOptions) {
        const defaults = {
            circling_radius: 100,
        };
        super({ ...defaults, ...config, role: roleOf({ type: "Melee", role: config.role }) });
    }
}

export default Melee;
