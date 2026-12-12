// Fog of war for the biome minimap: which parts of a map the player has seen.
//
// The map is split into square chunks of EXPLORE_CHUNK_TILES tiles; a chunk is
// revealed once its centre comes within REVEAL_RADIUS_TILES of the player. The
// revealed set is a bitset (one bit per chunk, row-major), stored in the save as
// base64: a 200×200-tile biome is 50×50 chunks = 2,500 bits ≈ 420 characters.

export const EXPLORE_CHUNK_TILES = 4;
// About half a landscape phone's view width, so the map reveals what was on screen.
export const REVEAL_RADIUS_TILES = 14;

export interface ChunkGrid {
    cols: number;
    rows: number;
}

// The chunk grid covering a map of the given size in tiles.
export function chunkGrid(widthTiles: number, heightTiles: number): ChunkGrid {
    return {
        cols: Math.ceil(widthTiles / EXPLORE_CHUNK_TILES),
        rows: Math.ceil(heightTiles / EXPLORE_CHUNK_TILES),
    };
}

export function emptyExplored(grid: ChunkGrid): Uint8Array {
    return new Uint8Array(Math.ceil((grid.cols * grid.rows) / 8));
}

export function isRevealed(bits: Uint8Array, index: number): boolean {
    return (bits[index >> 3]! & (1 << (index & 7))) !== 0;
}

function reveal(bits: Uint8Array, index: number): void {
    bits[index >> 3]! |= 1 << (index & 7);
}

// Whether the chunk holding tile (tx, ty) is revealed. Off-map tiles are not.
export function isTileRevealed(bits: Uint8Array, grid: ChunkGrid, tx: number, ty: number): boolean {
    const cx = Math.floor(tx / EXPLORE_CHUNK_TILES);
    const cy = Math.floor(ty / EXPLORE_CHUNK_TILES);
    if (cx < 0 || cy < 0 || cx >= grid.cols || cy >= grid.rows) return false;
    return isRevealed(bits, cy * grid.cols + cx);
}

/**
 * Reveals every chunk whose centre is within `radius` tiles of the point
 * (tx, ty), in tiles. Mutates `bits` and returns the indices it newly revealed
 * (empty when nothing changed), so the caller can repaint only those.
 */
export function revealAround(
    bits: Uint8Array,
    grid: ChunkGrid,
    tx: number,
    ty: number,
    radius: number = REVEAL_RADIUS_TILES
): number[] {
    const half = EXPLORE_CHUNK_TILES / 2;
    const reach = Math.ceil(radius / EXPLORE_CHUNK_TILES) + 1;
    const pcx = Math.floor(tx / EXPLORE_CHUNK_TILES);
    const pcy = Math.floor(ty / EXPLORE_CHUNK_TILES);
    const added: number[] = [];
    for (let cy = Math.max(0, pcy - reach); cy <= Math.min(grid.rows - 1, pcy + reach); cy++) {
        for (let cx = Math.max(0, pcx - reach); cx <= Math.min(grid.cols - 1, pcx + reach); cx++) {
            const dx = cx * EXPLORE_CHUNK_TILES + half - tx;
            const dy = cy * EXPLORE_CHUNK_TILES + half - ty;
            if (dx * dx + dy * dy >= radius * radius) continue;
            const index = cy * grid.cols + cx;
            if (isRevealed(bits, index)) continue;
            reveal(bits, index);
            added.push(index);
        }
    }
    return added;
}

export function encodeExplored(bits: Uint8Array): string {
    let binary = "";
    bits.forEach((byte) => (binary += String.fromCharCode(byte)));
    return btoa(binary);
}

// Decodes a saved bitset. A missing, corrupt or wrong-sized value (the map was
// regenerated at another size) starts the biome unexplored rather than throwing.
export function decodeExplored(data: string | undefined, grid: ChunkGrid): Uint8Array {
    const bits = emptyExplored(grid);
    if (!data) return bits;
    try {
        const binary = atob(data);
        if (binary.length !== bits.length) return bits;
        for (let i = 0; i < binary.length; i++) bits[i] = binary.charCodeAt(i);
    } catch {
        // Fall through to the empty map.
    }
    return bits;
}
