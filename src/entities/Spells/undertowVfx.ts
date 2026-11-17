import type { GameObjects } from "phaser";

// Five hand-shaped pixel frames. Coordinates are on a 64px logical grid;
// rectangles stay crisp at the game's pixel scale, without smooth vector rings.
export interface TidePixel {
    x: number;
    y: number;
    color: number;
}
const WATER = [0x174f62, 0x187b99, 0x28a8c5, 0x82e1ec, 0xe4fbf5] as const;
const STEAM = [0x768f9f, 0xa9c0cd, 0xe2e9e8, 0xfff4de] as const;
export const UNDERTOW_FRAME_COUNT = 5;

function waterFrame(frame: number): TidePixel[] {
    const pixels: TidePixel[] = []!;
    const radius = [26, 28, 28, 22, 15][frame]!;
    const phase = frame * 0.42;
    const span = [0.85, 1.1, 1.2, 1.05, 0.5][frame]!;
    for (let y = -17; y <= 17; y++)
        for (let x = -31; x <= 31; x++) {
            const distance = Math.hypot(x, y * 2);
            const angle = (Math.atan2(y * 2, x) - phase + Math.PI * 8) % ((Math.PI * 2) / 3);
            const thickness = frame === 4 ? 1.5 : 3 + 5 * Math.sin((angle / span) * Math.PI);
            const edge = radius - 6 * (angle / span) ** 2 - distance;
            if (angle > span || edge < 0 || edge > thickness) continue;
            const color =
                edge < 0.8
                    ? WATER[0]
                    : edge < 1.8 && angle > 0.22 && angle < span * 0.65
                      ? WATER[4]
                      : edge < 2.8
                        ? WATER[3]
                        : edge < 5.5
                          ? WATER[2]
                          : WATER[1];
            pixels.push({ x, y, color });
        }
    // A small centre eddy, not a bright impact star.
    if (frame < 4)
        for (let step = 0; step < 45; step++) {
            const t = step / 44;
            const a = t * Math.PI * 2.5 + phase;
            const r = (1 - t) * 7;
            pixels.push({
                x: Math.round(Math.cos(a) * r),
                y: Math.round(Math.sin(a) * r * 0.5),
                color: step % 4 ? WATER[2] : WATER[3],
            });
        }
    for (let i = 0; i < 7; i++) {
        const a = i * 2.4 + phase;
        const r = frame === 4 ? 8 + i * 1.4 : radius + 2;
        pixels.push({
            x: Math.round(Math.cos(a) * r),
            y: Math.round(Math.sin(a) * r * 0.5),
            color: i % 3 ? WATER[2] : WATER[3],
        });
    }
    return pixels;
}

function steamFrame(frame: number): TidePixel[] {
    const map = new Map<string, TidePixel>();
    const put = (x: number, y: number, color: number) => {
        x = Math.round(x);
        y = Math.round(y);
        map.set(`${x},${y}`, { x, y, color });
    };
    // Short, broken pressure ring anchored at the victim's feet.
    const radius = [7, 12, 15, 17, 19][frame]!;
    for (let i = 0; i < 90; i++) {
        if (frame >= 3 && i % 5 > 1) continue;
        if (frame === 4 && i % 11) continue;
        const a = (i / 90) * Math.PI * 2;
        const x = Math.cos(a) * radius;
        const y = Math.sin(a) * radius * 0.42 + 5;
        put(x, y + 1, STEAM[0]);
        put(x, y, i % 7 ? STEAM[2] : STEAM[3]);
    }
    // Three rising stems with chunky, stepped puff silhouettes.
    const heights = [9, 19, 31, 37, 40];
    for (let plume = 0; plume < 3; plume++) {
        const lean = [-1, 0.45, 1.1][plume]!;
        const height = heights[frame]! - plume * 4;
        const cx = lean * height * 0.45;
        const cy = -height;
        if (frame < 4)
            for (let y = -height + 3; y <= 3; y++) {
                if (frame === 3 && y > -height + 13) continue;
                const x = lean * -y * 0.45;
                put(x - 1, y, STEAM[1]);
                put(x, y, STEAM[2]);
                put(x + 1, y, STEAM[2]);
            }
        const size = [2, 3.5, 4.5, 3.5, 1.5][frame]!;
        for (let y = -8; y <= 8; y++)
            for (let x = -9; x <= 9; x++) {
                // Unequal lobes make a pixel steam puff, not a smooth ellipse.
                const inside =
                    (Math.abs(x) + Math.abs(y) * 1.4 < size * 1.7 &&
                        Math.abs(x) < size * 1.3 &&
                        Math.abs(y) < size * 0.85) ||
                    Math.hypot((x - 3) / 0.9, y + 2) < size * 0.65;
                if (!inside) continue;
                put(
                    cx + x,
                    cy + y,
                    y < -size * 0.25 ? STEAM[3] : x > 1 && y > 0 ? STEAM[1] : STEAM[2]
                );
            }
    }
    for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        put(Math.cos(a) * (radius + 3), Math.sin(a) * 8 - frame * 2, i % 2 ? STEAM[2] : STEAM[3]);
    }
    return [...map.values()];
}

export const UNDERTOW_WATER_FRAMES = Array.from({ length: UNDERTOW_FRAME_COUNT }, (_, i) =>
    waterFrame(i)
);
export const UNDERTOW_STEAM_FRAMES = Array.from({ length: UNDERTOW_FRAME_COUNT }, (_, i) =>
    steamFrame(i)
);

export function drawUndertowFrame(
    graphic: GameObjects.Graphics,
    frame: number,
    radius: number,
    steam: boolean
): void {
    graphic.clear();
    const pixels = (steam ? UNDERTOW_STEAM_FRAMES : UNDERTOW_WATER_FRAMES)[frame]!;
    const unit = (radius / 30) * (steam ? 1 : 0.8);
    for (const pixel of pixels) {
        graphic.fillStyle(pixel.color, 1);
        graphic.fillRect(
            Math.round(pixel.x * unit),
            Math.round(pixel.y * unit),
            Math.ceil(unit),
            Math.ceil(unit)
        );
    }
}
