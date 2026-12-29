import { describe, expect, it } from "vitest";
import { armoryCeiling } from "./armoryTier";

describe("armoryCeiling", () => {
    it("caps a Forest-only player's Armory at rare", () => {
        expect(armoryCeiling(["forest"])).toBe("rare");
        expect(armoryCeiling([])).toBe("rare");
    });

    it("adds epic once the Desert is open", () => {
        expect(armoryCeiling(["forest", "desert"])).toBe("epic");
    });

    it("adds legendary once the Tundra is open, as for saves from before biome locks", () => {
        expect(armoryCeiling(["forest", "desert", "tundra"])).toBe("legendary");
    });
});
