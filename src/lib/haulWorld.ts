// The running scene's side of the death haul test seam (#1164): the goals
// lab (`window.__progressionLab`) reaches the player and the game-over screen
// through whichever scene registered last. Scenes clear it on shutdown.

export interface Point {
    x: number;
    y: number;
}

/** A scene with the player in it (biome, town or trial). */
export interface HaulWorld {
    player(): Point;
    /** Moves the player to a point, or the nearest walkable one; returns it. */
    moveTo(point: Point): Point;
    killPlayer(): void;
    /** How the minimap marks the haul waiting in this scene, or null. */
    minimapHaulIcon(): "skull" | null;
}

/** The game-over screen. */
export interface GameOverScreen {
    texts(): string[];
    restart(): void;
}

let world: HaulWorld | null = null;
let gameOver: GameOverScreen | null = null;

export const haulWorld = (): HaulWorld | null => world;
export const gameOverScreen = (): GameOverScreen | null => gameOver;

/** Registers `w`; clearing only removes it if it is still the one registered. */
export function setHaulWorld(w: HaulWorld | null, owner?: HaulWorld): void {
    if (w) world = w;
    else if (!owner || world === owner) world = null;
}

export function setGameOverScreen(s: GameOverScreen | null, owner?: GameOverScreen): void {
    if (s) gameOver = s;
    else if (!owner || gameOver === owner) gameOver = null;
}
