import type { APIRequestContext, Page } from "@playwright/test";
import type { BiomeName } from "./biomes";

// Domain helpers for acceptance specs about each biome boss's hand-made arena
// (goals epic #1150: Forest #1157, Desert #1158, Tundra #1159).
//
// The arena is a POI drawn in Tiled and stamped into the biome map, so specs
// read where it sits from the map the game ships, in tiles. What the fight
// sees (where the arena stands in game, how much of it is open ground) comes
// from the God-mode seam `window.__progressionLab`; build PRs implement
// `ArenaLabApi` and these helpers do not change.

const TILE = 16;

/** A rectangle of map tiles: top-left tile and size. */
export interface TileRect {
    x: number;
    y: number;
    width: number;
    height: number;
}

/** The arena part of `window.__progressionLab` (God mode only). */
export interface ArenaLabApi {
    /** The tile under the current biome's arena centre, or null outside a biome. */
    arenaTile(): { x: number; y: number } | null;
    /**
     * The share (0-1) of tiles inside the arena's seal a player can stand on:
     * not water, not a tree, rock or wall.
     */
    arenaOpenGround(): number;
}

type LabWindow = Window & { __progressionLab?: ArenaLabApi };

export const arenaLab = (page: Page) => ({
    arenaTile: () => page.evaluate(() => (window as LabWindow).__progressionLab!.arenaTile()),
    arenaOpenGround: () =>
        page.evaluate(() => (window as LabWindow).__progressionLab!.arenaOpenGround()),
});

interface TiledObject {
    name: string;
    x: number;
    y: number;
    width?: number;
    height?: number;
}

interface TiledLayer {
    type: string;
    name: string;
    objects?: TiledObject[];
}

/**
 * The hand-made boss arena on `biome`'s shipped map, in tiles, or null when
 * the map has none (the game then finds a stand-in clearing at runtime).
 */
export async function arenaOnMap(
    request: APIRequestContext,
    biome: BiomeName
): Promise<TileRect | null> {
    const id = biome.toLowerCase();
    const res = await request.get(`/graphics/tilesets/biomes/${id}-map.tmj`);
    if (!res.ok()) throw new Error(`${id} map not served: HTTP ${res.status()}`);
    const map = (await res.json()) as { layers: TiledLayer[] };
    const zone = map.layers
        .filter((l) => l.type === "objectgroup" && l.name === "POI")
        .flatMap((l) => l.objects ?? [])
        .find((o) => o.name === "boss-arena");
    if (!zone) return null;
    return {
        x: Math.round(zone.x / TILE),
        y: Math.round(zone.y / TILE),
        width: Math.round((zone.width ?? 0) / TILE),
        height: Math.round((zone.height ?? 0) / TILE),
    };
}

/** The middle tile of a rectangle of tiles. */
export const centreTile = (rect: TileRect) => ({
    x: rect.x + Math.floor(rect.width / 2),
    y: rect.y + Math.floor(rect.height / 2),
});
