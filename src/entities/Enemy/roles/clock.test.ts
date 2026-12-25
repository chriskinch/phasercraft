import { describe, expect, it } from "vitest";
import { roleTime } from "./clock";

describe("roleTime", () => {
    it("counts each frame's delta once, from 0, whatever the loop's start time", () => {
        for (const start of [1234.5, 9_876_543.21]) {
            const scene = {};
            expect(roleTime(scene, start, 16)).toBe(0);
            expect(roleTime(scene, start, 16)).toBe(0); // a second enemy, same frame
            expect(roleTime(scene, start + 16, 16)).toBe(16);
            expect(roleTime(scene, start + 32, 16)).toBe(32);
        }
    });

    it("keeps a clock per scene", () => {
        const a = {};
        const b = {};
        roleTime(a, 0, 16);
        roleTime(a, 16, 16);
        expect(roleTime(b, 16, 16)).toBe(0);
    });
});
