import { describe, it, expect } from "vitest";
import { matchesAll } from "@/lib/filter";

describe("matchesAll", () => {
    it("passes everything when nothing is selected", () => {
        expect(matchesAll([], [])).toBe(true);
        expect(matchesAll([], ["a"])).toBe(true);
    });

    it("passes only items holding every selected key", () => {
        expect(matchesAll(["a", "b"], ["b", "c", "a"])).toBe(true);
        expect(matchesAll(["a", "b"], ["a", "c"])).toBe(false);
        expect(matchesAll(["a"], [])).toBe(false);
    });
});
