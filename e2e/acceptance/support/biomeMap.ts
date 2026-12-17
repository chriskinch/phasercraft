import type { APIRequestContext } from "@playwright/test";

// Domain helpers for acceptance specs about places on a biome's overworld map.
//
// They read the map the game actually ships (the built site's biome `.tmj`) and
// describe it in game terms: what is found in an area, which enemy packs guard
// it and which chests sit in it. Specs talk about tiles and creatures, never
// about Tiled layers or object names, so a change to how maps are stored only
// touches this file.

const TILE = 16;

export interface Pack {
    species: string[];
    /** Tile under the pack's centre. */
    tile: { x: number; y: number };
    leader?: string;
    /** 0-1 chance per run that the leader joins. */
    leaderChance: number;
    /** 0-1 chance the pack's first member is a miniboss. */
    minibossChance: number;
}

export interface Chest {
    size: "small" | "large";
    /** true: rolled per run (a bonus chest); false: there every run. */
    bonus: boolean;
}

export interface Area {
    packs: Pack[];
    chests: Chest[];
    /** Tile at the middle of the area. */
    centre: { x: number; y: number };
}

interface TiledObject {
    name: string;
    x: number;
    y: number;
    width?: number;
    height?: number;
    properties?: { name: string; value: unknown }[];
}

interface TiledLayer {
    type: string;
    name: string;
    objects?: TiledObject[];
}

const prop = (o: TiledObject, key: string): unknown =>
    o.properties?.find((p) => p.name === key)?.value;

export interface Biome {
    /** Everything found within `width × height` tiles from top-left tile `x, y`. */
    area(x: number, y: number, width: number, height: number): Area;
}

export async function openBiome(request: APIRequestContext, biome: string): Promise<Biome> {
    const res = await request.get(`/graphics/tilesets/biomes/${biome}-map.tmj`);
    if (!res.ok()) throw new Error(`${biome} map not served: HTTP ${res.status()}`);
    const map = (await res.json()) as { layers: TiledLayer[] };
    const objects = map.layers
        .filter((l) => l.type === "objectgroup" && l.name === "POI")
        .flatMap((l) => l.objects ?? []);

    return {
        area(x, y, width, height) {
            const centreOf = (o: TiledObject) => ({
                x: Math.floor((o.x + (o.width ?? 0) / 2) / TILE),
                y: Math.floor((o.y + (o.height ?? 0) / 2) / TILE),
            });
            const inside = objects.filter((o) => {
                const t = centreOf(o);
                return t.x >= x && t.x < x + width && t.y >= y && t.y < y + height;
            });
            return {
                centre: { x: x + (width - 1) / 2, y: y + (height - 1) / 2 },
                packs: inside
                    .filter((o) => o.name === "anchor")
                    .map((o) => ({
                        species: String(prop(o, "species") ?? "")
                            .split(",")
                            .map((s) => s.trim())
                            .filter(Boolean),
                        tile: centreOf(o),
                        leader: (prop(o, "leader") as string | undefined) || undefined,
                        leaderChance: Number(prop(o, "leaderChance") ?? 0),
                        minibossChance: Number(prop(o, "minibossBoost") ?? 0),
                    })),
                chests: inside
                    .filter((o) => o.name === "chest" || o.name === "chest-spot")
                    .map((o) => ({
                        size: prop(o, "size") === "large" ? "large" : "small",
                        bonus: o.name === "chest-spot",
                    })),
            };
        },
    };
}

/** Tile distance between two points (Chebyshev). */
export const tilesApart = (a: { x: number; y: number }, b: { x: number; y: number }) =>
    Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

/** The area's single enemy pack; fails the scenario if there is none or several. */
export function onlyPack(area: Area): Pack {
    const [pack, ...rest] = area.packs;
    if (!pack || rest.length) throw new Error(`expected one pack, found ${area.packs.length}`);
    return pack;
}
