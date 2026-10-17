import { describe, it, expect, vi, beforeEach } from "vitest";
import SelectScene from "./SelectScene";
import store from "@store";
import { selectCharacter } from "@store/gameReducer";
import { DEFAULT_SETTINGS, writeSettings, type StartLocation } from "@services/settingsStorage";

// chooseCharacter() routes a new run by the God-mode start location. Run it on
// a constructor-free scene with `scene.start` stubbed.
describe("SelectScene.chooseCharacter", () => {
    const start = (startLocation: StartLocation) => {
        writeSettings({ ...DEFAULT_SETTINGS, godMode: true, startLocation });
        const scene = Object.create(SelectScene.prototype) as {
            config: object;
            scene: { start: ReturnType<typeof vi.fn> };
            chooseCharacter(): void;
        };
        scene.config = {};
        scene.scene = { start: vi.fn() };
        scene.chooseCharacter();
        return scene.scene.start;
    };

    beforeEach(() => {
        store.dispatch(selectCharacter("Warrior"));
    });

    it("starts in town by default", () => {
        expect(start("default")).toHaveBeenCalledWith("TownScene", { type: "Warrior" });
    });

    it("starts in front of the forest cave's dungeon entrance for the cave start", () => {
        expect(start("cave")).toHaveBeenCalledWith("BiomeScene", {
            type: "Warrior",
            biome: "forest",
            poi: "dungeon-entrance",
        });
    });
});
