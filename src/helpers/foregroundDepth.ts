export interface GroundBounds {
    left: number;
    top: number;
    right: number;
    bottom: number;
}

/**
 * A foreground tile is the raised part of a structure, not its ground face.
 * Find the nearby ground footprint authored in the map's collision layer.
 * Its south edge separates actors on either side without counting transparent
 * artwork padding as solid ground. All coordinates use the same map units.
 */
export function foregroundDepth(
    tile: GroundBounds,
    footprints: readonly GroundBounds[]
): number | undefined {
    const reach = Math.max(tile.right - tile.left, tile.bottom - tile.top);
    let nearest = 2 * reach * reach;
    let depth: number | undefined;
    for (const footprint of footprints) {
        // Distance from the tile's lower edge to the authored ground shape.
        const dx = Math.max(footprint.left - tile.right, tile.left - footprint.right, 0);
        const dy = Math.max(footprint.top - tile.bottom, tile.bottom - footprint.bottom, 0);
        const distance = dx * dx + dy * dy;
        // Neighboring cells form a square: an arch overhang may be one row
        // above and slightly beside the post that supports it.
        if (dx > reach || dy > reach || distance > nearest || footprint.bottom < tile.top) continue;
        if (distance < nearest || depth === undefined || footprint.bottom > depth) {
            nearest = distance;
            depth = footprint.bottom;
        }
    }
    return depth;
}
