import type { Scene, GameObjects } from "phaser";
import type { DepthGroup } from "@config/depth";
import type { PlayerType } from "@entities/Player/AssignClass";
import type Enemy from "@entities/Enemy/Enemy";
import type UI from "@entities/UI/HUD";
import type NavigationMap from "@helpers/pathfinding";
import type Allies from "@entities/Minion/Allies";

// The surface of the gameplay scene (BiomeScene / TownScene) that entities,
// spells, loot and the HUD read off `this.scene`. These members are not part of
// the base Phaser `Scene`, so the call sites historically cast with inline
// `this.scene as Scene & { ... }` augmentations. `GameSceneLike` replaces every
// one of those scattered casts with a single named shape (issue #308).
//
// This is intentionally a standalone interface that the entities cast to, rather
// than something the scene classes `implements`: a couple of the members below
// are consumed off the scene but are not actually declared on BiomeScene /
// TownScene (see the per-member notes), so `implements` would force adding
// never-written fields and misrepresent the real class. The interface models
// what the consumers genuinely read; keeping it separate documents that seam
// honestly without changing any runtime behaviour.
export interface GameSceneLike extends Scene {
    navigation?: NavigationMap;
    player: PlayerType;
    enemies: GameObjects.Group;
    active_enemies: GameObjects.Group;
    // Written by Enemy.select()/deselect() and read by Player; the scene does
    // not declare this field, so it is `undefined` until an enemy is selected.
    selected: Enemy | null | undefined;
    depth_group: DepthGroup;
    zone: GameObjects.Zone;
    UI: UI;
    global_attack_delay: number;
    // The allied minion group (#731). Absent where minions can't be summoned
    // (the town); enemies then only ever target the player.
    allies?: Allies;
    // Player-owned stationary constructs (#709), separate from living minions.
    constructs?: GameObjects.Group;
}
