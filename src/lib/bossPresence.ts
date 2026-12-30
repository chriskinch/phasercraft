import type BossArena from "@/scenes/biomes/BossArena";

// The running biome's boss arena (#1156), for the goals test seam
// (`window.__progressionLab`): BiomeScene registers it on create and clears
// it on shutdown, as TownScene does with townPresence.

export interface BossHost {
    arena: BossArena;
    /** The arena's distance from the biome's entry, over the farthest walkable distance. */
    arenaDepth(): number;
    /** The tile under the arena's centre. */
    arenaTile(): { x: number; y: number };
    /** Share (0–1) of the tiles inside the arena's seal a player can stand on. */
    arenaOpenGround(): number;
    /** Back to town, as Esc in a biome does. */
    returnToTown(): void;
}

let host: BossHost | null = null;

export const bossHost = (): BossHost | null => host;

export function setBossHost(next: BossHost | null): void {
    host = next;
}
