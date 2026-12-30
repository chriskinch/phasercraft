import enemies from "@config/enemies";
import { applyDifficulty, difficultyLevel } from "@helpers/difficulty";
import { areaLevel, statMultiplierForLevel } from "@helpers/levelBands";
import type { BiomeId } from "@/scenes/biomes/biomes";
import type { EnemyType, PlayerStats } from "@/types/game";
import { godModeSetLevel } from "./gameReducer";
import type { RootState } from "./index";

// The difficulty retune's part of the goals epic test seam (#1153):
// `window.__progressionLab.retune`. God mode only, like the rest of the seam.
// Specs read area levels and creature numbers, set the player's level and
// defeat a creature to see the XP it pays.

type SpeciesRow = { health_max: number; damage: number; attack_speed: number };
const SPECIES = enemies as unknown as Record<string, SpeciesRow>;

/** The running biome, as the seam needs it. BiomeScene registers itself. */
export interface RetuneScene {
    readonly biomeId: BiomeId;
    /** A live player standing in the biome. */
    hasPlayer(): boolean;
    /** The area level where the player stands (unrounded). */
    areaLevelHere(): number;
    /** Spawns a regular `species` next to the player at stat `multiplier`. */
    spawnNearPlayer(species: EnemyType, multiplier: number): RetuneEnemy;
    /** The player defeats `enemy`: it pays XP as any kill does, then goes. */
    defeat(enemy: RetuneEnemy): void;
}

export interface RetuneEnemy {
    readonly level: number;
    readonly xp: number;
}

let scene: RetuneScene | undefined;

/** BiomeScene calls this on create (with itself) and on shutdown (with nothing). */
export function registerRetuneScene(next: RetuneScene | undefined): void {
    scene = next;
}

/** The running biome's area level at the player, rounded; null outside a biome. */
export function areaLevelHere(): number | null {
    return scene?.hasPlayer() ? Math.round(scene.areaLevelHere()) : null;
}

export interface RetuneLabApi {
    ready(): boolean;
    areaLevel(biome: BiomeId, fraction: number): number;
    creatureAt(
        species: string,
        biome: BiomeId,
        areaLevel: number
    ): { level: number; health: number; damage: number };
    speciesBase(species: string): { health: number; damage: number };
    setLevel(level: number): void;
    playerStats(): {
        attack_power: number;
        magic_power: number;
        defence: number;
        health_max: number;
    };
    defeat(species: string, areaLevel: number): Promise<number>;
}

interface StoreLike {
    getState(): RootState;
    dispatch(action: { type: string }): unknown;
}

function species(id: string): SpeciesRow {
    const row = SPECIES[id];
    if (!row) throw new Error(`Unknown species "${id}"`);
    return row;
}

export function retuneLab(store: StoreLike): RetuneLabApi {
    return {
        ready: () => scene?.hasPlayer() === true,
        areaLevel: (biome, fraction) => Math.round(areaLevel(biome, fraction)),
        // Every biome scales a species the same way: by level alone.
        creatureAt: (id, _biome, level) => {
            const base = species(id);
            const multiplier = statMultiplierForLevel(level);
            const scaled = applyDifficulty(base, multiplier);
            return {
                level: difficultyLevel(multiplier),
                health: scaled.health_max,
                damage: scaled.damage,
            };
        },
        speciesBase: (id) => {
            const { health_max, damage } = species(id);
            return { health: health_max, damage };
        },
        setLevel: (level) => {
            store.dispatch(godModeSetLevel(level));
        },
        playerStats: () => {
            const stats: Partial<PlayerStats> = store.getState().game.stats;
            return {
                attack_power: stats.attack_power ?? 0,
                magic_power: stats.magic_power ?? 0,
                defence: stats.defence ?? 0,
                health_max: stats.health_max ?? 0,
            };
        },
        defeat: async (id, level) => {
            if (!scene) throw new Error("No biome running");
            species(id);
            const before = store.getState().game.xp;
            const enemy = scene.spawnNearPlayer(id as EnemyType, statMultiplierForLevel(level));
            scene.defeat(enemy);
            return store.getState().game.xp - before;
        },
    };
}
