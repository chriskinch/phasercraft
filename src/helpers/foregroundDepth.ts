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

/**
 * Ground line of an object sprite: the deepest authored footprint under it.
 * Sprite bottoms include transparent padding below the collision shape, so a
 * player blocked just south of the shape would otherwise sort behind it.
 * A footprint counts when it overlaps the sprite's columns, ends inside its
 * rows and is at most twice its width: boundary walls ending further south or
 * spanning the map belong to other structures.
 */
export function footprintDepth(
    sprite: GroundBounds,
    footprints: readonly GroundBounds[]
): number | undefined {
    let depth: number | undefined;
    for (const footprint of footprints) {
        if (footprint.right <= sprite.left || footprint.left >= sprite.right) continue;
        if (footprint.right - footprint.left > 2 * (sprite.right - sprite.left)) continue;
        if (footprint.bottom <= sprite.top || footprint.bottom > sprite.bottom) continue;
        if (depth === undefined || footprint.bottom > depth) depth = footprint.bottom;
    }
    return depth;
}
