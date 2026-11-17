// @vitest-environment node
import { describe, expect, it } from "vitest";
import { poiActionLabel } from "./poiAction";

describe("poiActionLabel", () => {
    it("labels shops Enter and the gate Travel", () => {
        expect(poiActionLabel("shop", "locked")).toBe("Enter");
        expect(poiActionLabel("dungeon", "locked")).toBe("Travel");
    });

    it("offers the altar only while it is usable", () => {
        expect(poiActionLabel("altar", "locked")).toBeNull();
        expect(poiActionLabel("altar", "open")).toBe("Enter");
        expect(poiActionLabel("altar", "ascended")).toBe("Enter");
    });

    it("gives log-only POIs no button", () => {
        for (const type of ["inn", "storage", "unknown"]) {
            expect(poiActionLabel(type, "open")).toBeNull();
        }
    });
});
