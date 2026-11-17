import { describe, expect, it, vi } from "vitest";
import { Events, Scenes, type Scene } from "phaser";
import type Enemy from "@entities/Enemy/Enemy";
import SearingRayVisual from "./SearingRayVisual";

function fixture() {
    const events = new Events.EventEmitter();
    const rectangles: { x: number; y: number; color: number }[] = [];
    let color = 0;
    const graphics = {
        setDepth: vi.fn().mockReturnThis(),
        clear: vi.fn(() => {
            rectangles.length = 0;
        }),
        fillStyle: vi.fn((value: number) => {
            color = value;
        }),
        fillRect: vi.fn((x: number, y: number) => {
            rectangles.push({ x, y, color });
        }),
        destroy: vi.fn(),
    };
    const scene = { events, add: { graphics: () => graphics } } as unknown as Scene;
    const targets = [80, 160].map((x) => ({
        alive: true,
        body: { x, y: -8, width: 12, height: 16 },
    }));
    const aim = { x: 230, y: 0 };
    const visual = new SearingRayVisual(
        scene,
        () => ({ x: 0, y: 0 }),
        () => aim,
        () => targets as unknown as Enemy[],
        230
    );
    return { events, graphics, rectangles, targets, aim, visual };
}

describe("Searing Ray pixel visual", () => {
    it("draws snapped pixels and independently phased contacts on intersecting bodies", () => {
        const f = fixture();
        expect(f.rectangles.every((p) => Number.isInteger(p.x) && Number.isInteger(p.y))).toBe(
            true
        );
        const cap = (centre: number) =>
            f.rectangles
                .filter(
                    (p) =>
                        p.x >= centre - 10 &&
                        p.x <= centre + 28 &&
                        Math.abs(p.y) >= 8 &&
                        p.color < 0xffffff &&
                        p.color > 0xff0000
                )
                .map((p) => [p.x - centre, p.y, p.color]);
        expect(cap(86).length).toBeGreaterThan(0);
        expect(cap(86)).not.toEqual(cap(166));
        const initial = JSON.stringify(f.rectangles);
        f.events.emit(Scenes.Events.UPDATE, 100, 100);
        expect(JSON.stringify(f.rectangles)).not.toBe(initial);
        f.visual.cleanup();
    });

    it("omits contact flares on bodies outside the beam or dead targets", () => {
        const f = fixture();
        const count = f.rectangles.length;
        f.targets[0]!.alive = false;
        f.targets[1]!.body.y = 50;
        f.events.emit(Scenes.Events.UPDATE, 0, 0);
        expect(f.rectangles.length).toBeLessThan(count);
        f.visual.cleanup();
    });

    it("releases rendering and external listeners on shutdown, idempotently", () => {
        const f = fixture();
        f.events.emit(Scenes.Events.SHUTDOWN);
        f.visual.cleanup();
        expect(f.graphics.destroy).toHaveBeenCalledOnce();
        expect(f.events.listenerCount(Scenes.Events.UPDATE)).toBe(0);
        expect(f.events.listenerCount(Scenes.Events.SHUTDOWN)).toBe(0);
        f.graphics.clear.mockClear();
        f.events.emit(Scenes.Events.UPDATE, 100, 100);
        expect(f.graphics.clear).not.toHaveBeenCalled();
    });
});
