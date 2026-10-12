import type { Rect } from "@helpers/walkability";

// Where the God-mode spawn picker (#623) puts a creature: the nearest open spot
// beside the player. Pure, so the search is testable without a scene.

interface Point {
    x: number;
    y: number;
}

interface Size {
    width: number;
    height: number;
}

// Gap, in px, between the player and the nearest edge of the creature's body,
// so it never lands on top of the player.
export const DEBUG_SPAWN_GAP = 32;
// How far past the first ring the search widens, and in what steps.
export const DEBUG_SPAWN_RANGE = 320;
export const DEBUG_SPAWN_STEP = 32;
// Directions tried on each ring, starting to the player's right.
export const DEBUG_SPAWN_DIRECTIONS = 16;

/**
 * The first point, ring by ring outward from the player, where a creature of
 * `size` (centred on the point) fits on spawnable land and clear of the
 * player's own body. Null when nothing within range fits.
 */
export function findDebugSpawnPoint(
    player: Point & Size,
    size: Size,
    isSpawnable: (rect: Rect) => boolean
): Point | null {
    const first =
        Math.max(player.width, player.height) / 2 +
        Math.max(size.width, size.height) / 2 +
        DEBUG_SPAWN_GAP;
    const player_rect = centredRect(player, player);

    for (let radius = first; radius <= first + DEBUG_SPAWN_RANGE; radius += DEBUG_SPAWN_STEP) {
        for (let i = 0; i < DEBUG_SPAWN_DIRECTIONS; i++) {
            const angle = (i / DEBUG_SPAWN_DIRECTIONS) * Math.PI * 2;
            const point = {
                x: player.x + Math.cos(angle) * radius,
                y: player.y + Math.sin(angle) * radius,
            };
            const rect = centredRect(point, size);
            if (!overlaps(rect, player_rect) && isSpawnable(rect)) return point;
        }
    }
    return null;
}

function centredRect(point: Point, size: Size): Rect {
    return {
        x: point.x - size.width / 2,
        y: point.y - size.height / 2,
        width: size.width,
        height: size.height,
    };
}

function overlaps(a: Rect, b: Rect): boolean {
    return (
        a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
    );
}
