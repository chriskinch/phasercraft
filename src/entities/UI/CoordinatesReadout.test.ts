import { describe, it, expect, vi } from "vitest";

vi.mock("phaser", () => ({ Scenes: { Events: { POST_UPDATE: "postupdate" } } }));

import CoordinatesReadout, { coordinatesText } from "./CoordinatesReadout";

function makeScene() {
    const label = { text: "", setText: vi.fn(), setOrigin: vi.fn() };
    label.setOrigin.mockReturnValue(label);
    label.setText.mockImplementation((t: string) => {
        label.text = t;
        return label;
    });
    const scene = {
        add: { bitmapText: vi.fn(() => label) },
        events: { on: vi.fn(), off: vi.fn() },
    };
    return { scene, label };
}

describe("coordinatesText", () => {
    it("rounds to whole px", () => {
        expect(coordinatesText({ x: 12.4, y: 99.6 })).toBe("X 12  Y 100");
    });
});

describe("CoordinatesReadout", () => {
    it("draws the target's position, skipping unchanged text and a missing target", () => {
        const { scene, label } = makeScene();
        let target: { x: number; y: number } | undefined;
        const readout = new CoordinatesReadout(scene as never, () => target);
        expect(scene.events.on).toHaveBeenCalledWith("postupdate", readout.draw, readout);

        readout.draw();
        expect(label.setText).not.toHaveBeenCalled();

        target = { x: 5, y: 7 };
        readout.draw();
        readout.draw();
        expect(label.setText).toHaveBeenCalledTimes(1);
        expect(label.text).toBe("X 5  Y 7");
    });

    it("detaches its listener once on cleanup", () => {
        const { scene } = makeScene();
        const readout = new CoordinatesReadout(scene as never, () => undefined);

        readout.cleanup();
        readout.cleanup();

        expect(scene.events.off).toHaveBeenCalledTimes(1);
        expect(scene.events.off).toHaveBeenCalledWith("postupdate", readout.draw, readout);
    });
});
