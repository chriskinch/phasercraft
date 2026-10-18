import { describe, it, expect, vi } from "vitest";
import Resource from "./Resource";

type Fake = Record<string, unknown>;

function makeFake(props: Fake): Resource {
    return Object.assign(Object.create(Resource.prototype), props) as Resource;
}

function makeBar() {
    return { x: 0, y: 0, setVisible: vi.fn() };
}

describe("Resource.lockGraphicsXY", () => {
    it("pins every bar to the container position plus the resource offset", () => {
        const background = makeBar();
        const current = makeBar();
        const resource = makeFake({
            bars: { background, current },
            container: { x: 100, y: 50 },
            x: 3,
            y: 4,
        });

        resource.lockGraphicsXY();

        expect(background).toMatchObject({ x: 103, y: 54 });
        expect(current).toMatchObject({ x: 103, y: 54 });
    });
});

describe("Resource.remove", () => {
    it("hides every bar and destroys the resource", () => {
        const background = makeBar();
        const current = makeBar();
        const destroy = vi.fn();
        const resource = makeFake({ bars: { background, current }, destroy });

        resource.remove();

        expect(background.setVisible).toHaveBeenCalledWith(false);
        expect(current.setVisible).toHaveBeenCalledWith(false);
        expect(destroy).toHaveBeenCalledTimes(1);
    });
});

describe("Resource.setRegenerationRate", () => {
    it("creates a paused looping timer whose delay follows the regen rate", () => {
        const timer = {};
        const addEvent = vi.fn().mockReturnValue(timer);
        const resource = makeFake({
            scene: { time: { addEvent } },
            stats: { regen_rate: 2 },
        });

        expect(resource.setRegenerationRate()).toBe(timer);

        expect(addEvent).toHaveBeenCalledWith(
            expect.objectContaining({
                delay: 2001,
                loop: true,
                paused: true,
                callbackScope: resource,
            })
        );
    });

    it("uses a minimal delay when regen rate is zero", () => {
        const addEvent = vi.fn();
        const resource = makeFake({
            scene: { time: { addEvent } },
            stats: { regen_rate: 0 },
        });

        resource.setRegenerationRate();

        expect(addEvent).toHaveBeenCalledWith(expect.objectContaining({ delay: 1 }));
    });
});

describe("Resource.doTick", () => {
    it("regenerates the resource", () => {
        const resource = makeFake({
            stats: { value: 1, max: 10, regen_rate: 1, regen_value: 2 },
            bars: { current: { setDisplaySize: vi.fn() } },
            width: 10,
            height: 2,
            emit: vi.fn(),
        });

        resource.doTick();

        expect(resource.stats.value).toBe(3);
    });
});

describe("Resource.drawBar", () => {
    it("adds a tinted, sized white quad at the resource position with the given depth", () => {
        const image = {
            setOrigin: vi.fn().mockReturnThis(),
            setDisplaySize: vi.fn().mockReturnThis(),
            setTint: vi.fn().mockReturnThis(),
            setDepth: vi.fn().mockReturnThis(),
        };
        const add = { image: vi.fn().mockReturnValue(image) };
        const resource = makeFake({ scene: { add }, x: 7, y: 9 });

        const result = resource.drawBar({
            type: "current",
            colour: 0xff0000,
            width: 40,
            height: 6,
            depth: 999,
        });

        expect(result).toBe(image);
        expect(add.image).toHaveBeenCalledWith(7, 9, "__WHITE");
        expect(image.setOrigin).toHaveBeenCalledWith(0, 0);
        expect(image.setDisplaySize).toHaveBeenCalledWith(40, 6);
        expect(image.setTint).toHaveBeenCalledWith(0xff0000);
        expect(image.setDepth).toHaveBeenCalledWith(999);
    });
});
