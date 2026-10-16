import { GameObjects, Math as PhaserMath } from "phaser";
import { setDepthIfChanged, type DepthTarget } from "./setDepthIfChanged";

export type CharacterModel = { hero: GameObjects.Sprite } | { monster: GameObjects.Sprite };
const foot = new PhaserMath.Vector2();

export function characterModel(character: CharacterModel): GameObjects.Sprite {
    return "hero" in character ? character.hero : character.monster;
}

/** World-space ground contact, including sprite origin and every parent scale. */
export function sortAtFeet(target: DepthTarget, model: GameObjects.Sprite): void {
    model.getBottomCenter(foot, true);
    setDepthIfChanged(target, foot.y);
}

export function sortCharacter(character: CharacterModel & DepthTarget): void {
    sortAtFeet(character, characterModel(character));
}

/** sortBase is the number of tile rows from this tile to its prop's bottom row. */
export function tileGroundDepth(worldY: number, tileHeight: number, sortBase = 0): number {
    return worldY + tileHeight * (sortBase + 1);
}
