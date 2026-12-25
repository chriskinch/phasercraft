import type { GameObjects, Physics, Scene } from "phaser";
import store from "@store";
import SealedScroll from "@entities/Loot/SealedScroll";
import Schematic from "@entities/Loot/Schematic";
import Special from "@entities/Loot/Special";
import Crafting from "@entities/Loot/Crafting";
import PassiveScroll from "@entities/Loot/PassiveScroll";
import Scroll from "@entities/Loot/Scroll";
import { MONSTER_PART_SOURCES, PASSIVE_DEFS, RECIPES, SPELL_DEFS } from "@/types/game";
import type { PassiveType, SpellType } from "@/types/game";
import type { DropKind } from "@store/dropLab";
import type { GameSceneLike } from "@/types/scene";

// The Phaser half of the drop tool (#1163): spawns one drop of a kind at the
// player's feet and resolves when the player has picked it up. Which item of
// the kind is a fixed, valid choice; a passive scroll is never epic.

const firstPassive = (epic: boolean): PassiveType =>
    (Object.keys(PASSIVE_DEFS) as PassiveType[]).find(
        (id) => (PASSIVE_DEFS[id].tier === "epic") === epic
    )!;

function spawn(scene: Scene, kind: DropKind, x: number, y: number): GameObjects.Sprite {
    const at = { scene, x, y };
    const game = store.getState().game;
    switch (kind) {
        case "sealed-scroll":
            return new SealedScroll({ ...at, school: "fire" });
        case "schematic": {
            // One the player doesn't know, so it is held, not paid out as coins.
            const recipe = RECIPES.find((r) => !game.recipes.includes(r.id)) ?? RECIPES[0]!;
            return new Schematic({ ...at, recipeId: recipe.id });
        }
        case "special":
            return new Special(at);
        case "monster-part":
            return new Crafting({ ...at, key: Object.keys(MONSTER_PART_SOURCES)[0]! });
        case "epic-passive-scroll":
            return new PassiveScroll({ ...at, passive: firstPassive(true) });
        case "passive-scroll":
            return new PassiveScroll({ ...at, passive: firstPassive(false) });
        case "spell-scroll":
            return new Scroll({ ...at, spell: Object.keys(SPELL_DEFS)[0] as SpellType, level: 1 });
    }
}

export function dropAtPlayer(scene: Scene, kind: DropKind): Promise<void> {
    const { player } = scene as unknown as GameSceneLike;
    // On the player's physics body (their feet), not the sprite's origin, and
    // held still, so the pickup overlaps as soon as it activates.
    const body = player.body as Physics.Arcade.Body | null;
    const at = body?.center ?? { x: player.x, y: player.y };
    return new Promise((resolve) => {
        const drop = spawn(scene, kind, at.x, at.y);
        drop.once("loot:collect", () => resolve());
        (drop.body as Physics.Arcade.Body | null)?.setVelocity(0, 0);
    });
}
