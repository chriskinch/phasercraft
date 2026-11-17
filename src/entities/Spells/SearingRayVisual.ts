import { Scenes, type GameObjects, type Scene } from "phaser";
import type Enemy from "@entities/Enemy/Enemy";
import { beamIntersectsBody, beamSegment, type BeamPoint } from "./beamGeometry";

type Vertex = readonly [number, number];
const FIRE = { cream: 0xfff3ba, gold: 0xffb32b, orange: 0xff8b08 };

function inside(x: number, y: number, polygon: readonly Vertex[]): boolean {
    let hit = false;
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
        const [ax, ay] = polygon[i]!;
        const [bx, by] = polygon[j]!;
        if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) hit = !hit;
    }
    return hit;
}

// Eight independently offset poses. Pre-rasterized once: no polygon hit-tests
// or generated textures are needed during the scene update.
const CAP_FRAMES = Array.from({ length: 8 }, (_, frame) => {
    const upper = [0, 4, 6, 2, -2, -4, -2, 2][frame]!;
    const lower = [4, 0, -4, -2, 2, 6, 4, 0][frame]!;
    const outline: Vertex[] = [
        [-12, 0],
        [-9, -4],
        [-6, -8],
        [-1, -11],
        [7, -14],
        [19 + upper, -17],
        [14, -10],
        [31 + upper, -15],
        [22, -7],
        [40 + upper, -10],
        [28, -3],
        [15, -2],
        [8, 0],
        [17, 2],
        [33 + lower, 3],
        [23, 6],
        [36 + lower, 12],
        [20, 9],
        [25 + lower, 17],
        [10, 12],
        [4, 12],
        [-4, 8],
        [-8, 4],
    ];
    const hot: Vertex[] = [
        [-11, 0],
        [-6, -5],
        [1, -8],
        [5, -9],
        [1, -4],
        [8, -6],
        [4, -2],
        [0, 0],
        [5, 2],
        [9, 6],
        [2, 4],
        [3, 7],
        [-4, 4],
    ];
    const pixels: { x: number; y: number; color: number }[] = [];
    for (let x = -12; x <= 46; x += 1) {
        for (let y = -18; y <= 18; y += 1) {
            if (!inside(x + 0.5, y + 0.5, outline)) continue;
            const edge = !inside(x + 0.5, y + 1.5, outline) || !inside(x + 0.5, y - 0.5, outline);
            pixels.push({
                x,
                y,
                color: inside(x + 0.5, y + 0.5, hot) ? FIRE.cream : edge ? FIRE.orange : FIRE.gold,
            });
        }
    }
    return pixels;
});

/** Spell-local pixel VFX; collision and damage remain owned by ChanneledBeam. */
export default class SearingRayVisual {
    private graphics?: GameObjects.Graphics;
    private elapsed = 0;
    private nextPhase = 0;
    private phases = new WeakMap<Enemy, number>();

    constructor(
        private scene: Scene,
        private origin: () => BeamPoint,
        private aim: () => BeamPoint,
        private targets: () => Enemy[],
        private length: number
    ) {
        this.graphics = scene.add.graphics().setDepth(1002);
        scene.events.on(Scenes.Events.UPDATE, this.update, this);
        scene.events.once(Scenes.Events.SHUTDOWN, this.cleanup, this);
        this.update(0, 0);
    }

    private update(_time: number, delta: number): void {
        const graphics = this.graphics;
        if (!graphics) return;
        this.elapsed += delta;
        graphics.clear();
        const segment = beamSegment(this.origin(), this.aim(), this.length);
        const dx = segment.end.x - segment.start.x;
        const dy = segment.end.y - segment.start.y;
        const length = Math.hypot(dx, dy);
        if (!length) return;
        const ux = dx / length;
        const uy = dy / length;
        // Rasterize in world-aligned square clusters, even when aiming diagonally.
        const pixel = (x: number, y: number, color: number, size = 2) => {
            const grid = Math.min(2, size);
            graphics.fillStyle(color, 1);
            graphics.fillRect(
                Math.round((segment.start.x + ux * x - uy * y) / grid) * grid,
                Math.round((segment.start.y + uy * x + ux * y) / grid) * grid,
                size,
                size
            );
        };
        const frame = Math.floor(this.elapsed / 90);
        const noise = (seed: number) => (Math.imul(seed + 17, 1103515245) >>> 16) & 7;
        const { cream, orange } = FIRE;
        for (let x = 0; x < length; x += 2) {
            const variation = noise(Math.floor(x / 6) + frame);
            const edge = variation === 0 ? 6 : variation === 1 ? 2 : 4;
            for (let y = -edge; y <= edge; y += 2) {
                pixel(x, y, Math.abs(y) <= 2 ? cream : orange);
            }
        }
        for (const target of this.targets()) {
            if (!target.alive || !target.body || !beamIntersectsBody(segment, target.body))
                continue;
            let phase = this.phases.get(target);
            if (phase === undefined) {
                phase = this.nextPhase++ * 2.7;
                this.phases.set(target, phase);
            }
            const body = target.body;
            const cx = body.x + body.width / 2 - segment.start.x;
            const cy = body.y + body.height / 2 - segment.start.y;
            const contact = Math.max(0, Math.min(length, cx * ux + cy * uy));
            const tick = Math.floor(this.elapsed / 100 + phase);
            // A torn, left-facing plasma front with asymmetric swept tails.
            for (const point of CAP_FRAMES[tick % CAP_FRAMES.length]!) {
                pixel(contact + point.x * 0.8, point.y * 0.8, point.color, 1);
            }
            for (const side of [-1, 1]) {
                const wispX = contact + 8 + noise(tick + side);
                for (let j = 0; j < 4; j++) {
                    pixel(
                        wispX + j * 2,
                        side * (12 + (j === 1 ? 2 : 0)),
                        j === 1 ? 0xead4ff : 0xb88bfa
                    );
                }
            }
        }
        // Sparse arcane fragments drift beside the channel, not on its axis.
        for (let i = 0; i < 14; i++) {
            const step = Math.floor(this.elapsed / 120);
            const x = (i * 37 + step * 2) % length;
            const side = i % 2 ? 1 : -1;
            const y = side * (10 + noise(i + step) * 2);
            pixel(x, y, i % 3 ? 0xb88bfa : 0xead4ff);
            if (i % 4 === 0) {
                pixel(x - 2, y, 0xa66be0);
                pixel(x + 2, y, 0xb88bfa);
                pixel(x, y - 2, 0xead4ff);
                pixel(x, y + 2, 0xa66be0);
            }
        }
    }

    cleanup(): void {
        if (!this.graphics) return;
        this.scene.events.off(Scenes.Events.UPDATE, this.update, this);
        this.scene.events.off(Scenes.Events.SHUTDOWN, this.cleanup, this);
        this.graphics.destroy();
        this.graphics = undefined;
    }
}
