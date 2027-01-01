import { GameObjects, Scene, Textures, Tilemaps } from "phaser";
import store from "@store";
import { setExplored } from "@store/gameReducer";
import type { BiomeId } from "@/scenes/biomes/biomes";
import {
    EXPLORE_CHUNK_TILES,
    chunkGrid,
    decodeExplored,
    encodeExplored,
    isTileRevealed,
    revealAround,
    type ChunkGrid,
} from "@/lib/exploredMap";

// The biome minimap (top right, under the coin purse): the whole map, black
// until explored. Terrain colours are baked once from the tilemap into a
// one-pixel-per-tile canvas; unexplored chunks are painted black in the same
// canvas and repainted with terrain as they are revealed. The revealed set is
// kept here and flushed to the store (and so the save) once a second.

// On-screen size of the longer map side, in px.
export const MINIMAP_SIZE = 80;
const FLUSH_MS = 1000;
// Terrain is dimmed so the markers read on top of it.
const DIM = 0.82;
// Standing props (trees, rocks) darken the ground under them.
const PROP_SHADE = 0.55;
const TOWN_COLOUR = 0xff6fb5;
const POI_COLOUR = 0xf5c542;
// The biome boss's arena (#1156): red, so the next challenge stands out.
const BOSS_COLOUR = 0xe0453a;
const FRAME_COLOUR = 0x8a7a5a;
// The death haul (#1164): a red-eyed skull like its chest's clasp, one screen px
// per cell. Shown even through fog, since it's where you fell, and the only hint
// of where the haul lies.
const HAUL_SKULL = [
    "..ooooo..",
    ".obbbbbo.",
    "obbbbbbbo",
    "obrrbrrbo",
    "obrrbrrbo",
    "obbbobbbo",
    ".obbbbbo.",
    ".obobobo.",
    "..ooooo..",
];
const HAUL_SKULL_COLOURS: Record<string, number> = { o: 0x1e1820, b: 0xece4d2, r: 0xe62828 };
// Marker sizes in screen px: legible at a fraction of a pixel per tile.
const DOT_RADIUS = 3;
const ARROW_RADIUS = 4.5;
// Below this speed (px/s) the arrow keeps its last heading.
const HEADING_MIN_SPEED = 5;

export interface MinimapPoi {
    // Centre, in map tiles.
    x: number;
    y: number;
    town: boolean;
    // The biome boss's arena (#1156).
    boss?: boolean;
}

export interface MinimapView {
    // Player and camera view, in world px.
    x: number;
    y: number;
    velocity: { x: number; y: number };
    view: { x: number; y: number; width: number; height: number };
}

interface MinimapConfig {
    biome: BiomeId;
    map: Tilemaps.Tilemap;
    // World px per map pixel (BiomeMap.scale).
    scale: number;
    terrainLayer: string;
    pathLayer: string;
    propLayers: string[];
}

// RGB of a tile's centre pixel, cached per tile index.
function tileColour(scene: Scene, tile: Tilemaps.Tile, cache: Map<number, number>): number {
    const cached = cache.get(tile.index);
    if (cached !== undefined) return cached;
    let rgb = 0;
    const tileset = tile.tileset;
    const coords = tileset?.getTileTextureCoordinates(tile.index) as {
        x: number;
        y: number;
    } | null;
    const key = tileset?.image?.key;
    if (tileset && coords && key) {
        const colour = scene.textures.getPixel(
            coords.x + Math.floor(tileset.tileWidth / 2),
            coords.y + Math.floor(tileset.tileHeight / 2),
            key
        );
        if (colour) rgb = (colour.red << 16) | (colour.green << 8) | colour.blue;
    }
    cache.set(tile.index, rgb);
    return rgb;
}

function shade(rgb: number, f: number): number {
    const r = Math.round(((rgb >> 16) & 0xff) * f);
    const g = Math.round(((rgb >> 8) & 0xff) * f);
    const b = Math.round((rgb & 0xff) * f);
    return (r << 16) | (g << 8) | b;
}

// The map's POI zones: `town-exit` is the town entrance, the rest are POIs.
export function readPois(map: Tilemaps.Tilemap): MinimapPoi[] {
    const layer = map.getObjectLayer("POI");
    if (!layer) return [];
    return layer.objects.map((object) => ({
        x: ((object.x ?? 0) + (object.width ?? 0) / 2) / map.tileWidth,
        y: ((object.y ?? 0) + (object.height ?? 0) / 2) / map.tileHeight,
        town: object.name === "town-exit",
    }));
}

class Minimap extends GameObjects.Container {
    private biome!: BiomeId;
    private cols!: number;
    private rows!: number;
    // World px per map tile.
    private tile_px!: number;
    // Screen px per map tile.
    private px!: number;
    private grid!: ChunkGrid;
    private bits!: Uint8Array;
    private terrain!: Uint32Array;
    private texture_key!: string;
    private canvas?: Textures.CanvasTexture;
    private image_data?: ImageData;
    private markers!: GameObjects.Graphics;
    private pois: MinimapPoi[] = [];
    private dirty = false;
    private flush_timer?: Phaser.Time.TimerEvent;
    private heading = -Math.PI / 2;
    private last_tile = "";
    private cleaned = false;

    constructor(scene: Scene, config: MinimapConfig) {
        super(scene, 0, 0);
        const { biome, map, scale } = config;
        this.biome = biome;
        this.cols = map.width;
        this.rows = map.height;
        this.tile_px = map.tileWidth * scale;
        this.px = MINIMAP_SIZE / Math.max(this.cols, this.rows);
        this.grid = chunkGrid(this.cols, this.rows);
        this.bits = decodeExplored(store.getState().game.explored?.[biome], this.grid);
        this.pois = readPois(map);
        this.terrain = this.bakeTerrain(config);

        this.texture_key = `minimap-${biome}`;
        if (scene.textures.exists(this.texture_key)) scene.textures.remove(this.texture_key);
        this.canvas =
            scene.textures.createCanvas(this.texture_key, this.cols, this.rows) ?? undefined;
        this.canvas?.setFilter(Textures.FilterMode.NEAREST);
        this.image_data = this.canvas?.getContext().createImageData(this.cols, this.rows);
        this.paintAll();

        const width = this.cols * this.px;
        const height = this.rows * this.px;
        const frame = scene.add.graphics();
        frame.fillStyle(0x000000, 1).fillRect(-3, -3, width + 6, height + 6);
        frame.lineStyle(1, FRAME_COLOUR, 1).strokeRect(-3.5, -3.5, width + 7, height + 7);
        const image = scene.add.image(0, 0, this.texture_key).setOrigin(0, 0);
        image.setDisplaySize(width, height);
        this.markers = scene.add.graphics();
        this.add([frame, image, this.markers]);

        this.flush_timer = scene.time.addEvent({
            delay: FLUSH_MS,
            loop: true,
            callback: this.flush,
            callbackScope: this,
        });

        scene.add.existing(this);
        this.setScrollFactor(0);
    }

    // One colour per tile: terrain, overridden by paths, darkened under props.
    private bakeTerrain({ map, terrainLayer, pathLayer, propLayers }: MinimapConfig): Uint32Array {
        const cache = new Map<number, number>();
        const terrain = map.getLayer(terrainLayer)?.data;
        const paths = map.getLayer(pathLayer)?.data;
        const props = propLayers
            .map((name) => map.getLayer(name)?.data)
            .filter((data): data is Tilemaps.Tile[][] => data !== undefined);
        const out = new Uint32Array(this.cols * this.rows);
        for (let y = 0; y < this.rows; y++) {
            for (let x = 0; x < this.cols; x++) {
                const ground = paths?.[y]?.[x] ?? terrain?.[y]?.[x];
                let rgb = ground ? tileColour(this.scene, ground, cache) : 0;
                if (props.some((layer) => layer[y]?.[x])) rgb = shade(rgb, PROP_SHADE);
                out[y * this.cols + x] = shade(rgb, DIM);
            }
        }
        return out;
    }

    private writePixel(x: number, y: number): void {
        const data = this.image_data?.data;
        if (!data) return;
        const i = (y * this.cols + x) * 4;
        const rgb = isTileRevealed(this.bits, this.grid, x, y)
            ? this.terrain[y * this.cols + x]!
            : 0;
        data[i] = (rgb >> 16) & 0xff;
        data[i + 1] = (rgb >> 8) & 0xff;
        data[i + 2] = rgb & 0xff;
        data[i + 3] = 255;
    }

    private paintAll(): void {
        for (let y = 0; y < this.rows; y++) {
            for (let x = 0; x < this.cols; x++) this.writePixel(x, y);
        }
        this.upload();
    }

    private paintChunks(indices: number[]): void {
        for (const index of indices) {
            const x0 = (index % this.grid.cols) * EXPLORE_CHUNK_TILES;
            const y0 = Math.floor(index / this.grid.cols) * EXPLORE_CHUNK_TILES;
            for (let y = y0; y < Math.min(y0 + EXPLORE_CHUNK_TILES, this.rows); y++) {
                for (let x = x0; x < Math.min(x0 + EXPLORE_CHUNK_TILES, this.cols); x++) {
                    this.writePixel(x, y);
                }
            }
        }
        this.upload();
    }

    private upload(): void {
        if (!this.canvas || !this.image_data) return;
        this.canvas.putData(this.image_data, 0, 0);
        this.canvas.refresh();
    }

    // Reveals around the player and redraws the markers. Call once a frame.
    update(view: MinimapView): void {
        if (this.cleaned) return;
        const tx = view.x / this.tile_px;
        const ty = view.y / this.tile_px;
        const { x: vx, y: vy } = view.velocity;
        if (vx * vx + vy * vy > HEADING_MIN_SPEED * HEADING_MIN_SPEED) {
            this.heading = Math.atan2(vy, vx);
        }

        const tile = `${Math.floor(tx)},${Math.floor(ty)}`;
        if (tile !== this.last_tile) {
            this.last_tile = tile;
            const added = revealAround(this.bits, this.grid, tx, ty);
            if (added.length) {
                this.paintChunks(added);
                this.dirty = true;
            }
        }
        this.drawMarkers(tx, ty, view.view);
    }

    private drawMarkers(tx: number, ty: number, view: MinimapView["view"]): void {
        const g = this.markers.clear();
        const px = this.px;

        // What the camera shows.
        g.lineStyle(1, 0xffffff, 0.6).strokeRect(
            Math.round((view.x / this.tile_px) * px) + 0.5,
            Math.round((view.y / this.tile_px) * px) + 0.5,
            Math.max(2, Math.round((view.width / this.tile_px) * px)),
            Math.max(2, Math.round((view.height / this.tile_px) * px))
        );

        for (const poi of this.pois) {
            if (!poi.town && !isTileRevealed(this.bits, this.grid, poi.x, poi.y)) continue;
            g.fillStyle(poi.town ? TOWN_COLOUR : poi.boss ? BOSS_COLOUR : POI_COLOUR, 1)
                .lineStyle(1, 0x000000, 1)
                .fillCircle(poi.x * px, poi.y * px, DOT_RADIUS)
                .strokeCircle(poi.x * px, poi.y * px, DOT_RADIUS);
        }

        const haul = this.haulTile();
        if (haul) this.drawSkull(haul.x * px, haul.y * px);

        // The player: an arrow along their last heading.
        const cx = tx * px;
        const cy = ty * px;
        const point = (r: number, a: number) => ({
            x: cx + Math.cos(this.heading + a) * r,
            y: cy + Math.sin(this.heading + a) * r,
        });
        const tip = point(ARROW_RADIUS, 0);
        const left = point(ARROW_RADIUS, (Math.PI * 4) / 5);
        const right = point(ARROW_RADIUS, -(Math.PI * 4) / 5);
        g.fillStyle(0xffffff, 1)
            .lineStyle(1, 0x000000, 1)
            .fillTriangle(tip.x, tip.y, left.x, left.y, right.x, right.y)
            .strokeTriangle(tip.x, tip.y, left.x, left.y, right.x, right.y);
    }

    private drawSkull(cx: number, cy: number): void {
        const half = HAUL_SKULL.length / 2;
        const left = Math.round(cx - half);
        const top = Math.round(cy - half);
        HAUL_SKULL.forEach((row, y) =>
            [...row].forEach((cell, x) => {
                const colour = HAUL_SKULL_COLOURS[cell];
                if (colour === undefined) return;
                this.markers.fillStyle(colour, 1).fillRect(left + x, top + y, 1, 1);
            })
        );
    }

    // The haul waiting in this biome, in map tiles, or null.
    private haulTile(): { x: number; y: number } | null {
        const haul = store.getState().game.haul;
        if (!haul || haul.biome !== this.biome) return null;
        return { x: haul.x / this.tile_px, y: haul.y / this.tile_px };
    }

    /** How the minimap marks the haul waiting here (#1164), or null. */
    haulIcon(): "skull" | null {
        return !this.cleaned && this.haulTile() ? "skull" : null;
    }

    /** Marks the boss arena centred on world point `x, y` (#1156); shown once explored. */
    addBossArena(x: number, y: number): void {
        this.pois.push({ x: x / this.tile_px, y: y / this.tile_px, town: false, boss: true });
    }

    /** True when the minimap shows the boss arena (it has been explored). */
    showsBossArena(): boolean {
        return this.pois.some(
            (poi) => poi.boss && isTileRevealed(this.bits, this.grid, poi.x, poi.y)
        );
    }

    // Top-right corner of the minimap's frame, in screen px.
    place(right: number, top: number): void {
        this.setPosition(Math.round(right - this.cols * this.px), Math.round(top));
    }

    flush(): void {
        if (!this.dirty) return;
        this.dirty = false;
        store.dispatch(setExplored(this.biome, encodeExplored(this.bits)));
    }

    // Idempotent: saves what was revealed, then releases the timer and texture.
    cleanup(): void {
        if (this.cleaned) return;
        this.cleaned = true;
        this.flush();
        this.flush_timer?.remove();
        this.flush_timer = undefined;
        // destroy() clears `this.scene`, so take the texture manager first.
        const textures = this.scene?.textures;
        this.destroy();
        if (textures?.exists(this.texture_key)) textures.remove(this.texture_key);
        this.canvas = undefined;
        this.image_data = undefined;
    }
}

export default Minimap;
