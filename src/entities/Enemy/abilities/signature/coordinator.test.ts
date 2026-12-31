import { describe, expect, it } from "vitest";
import { MAX_TELEGRAPHS, claimTelegraph, releaseTelegraph } from "./coordinator";

describe("telegraph cap", () => {
    it("lets 2 moves wind up per target and holds a third until one ends", () => {
        const scene = {};
        const player = {};
        const [a, b, c] = [{}, {}, {}];
        expect(MAX_TELEGRAPHS).toBe(2);
        expect(claimTelegraph(scene, player, a)).toBe(true);
        expect(claimTelegraph(scene, player, b)).toBe(true);
        expect(claimTelegraph(scene, player, c)).toBe(false);
        releaseTelegraph(scene, a);
        expect(claimTelegraph(scene, player, c)).toBe(true);
    });

    it("counts per target and per scene", () => {
        const scene = {};
        const [p1, p2] = [{}, {}];
        expect(claimTelegraph(scene, p1, {})).toBe(true);
        expect(claimTelegraph(scene, p1, {})).toBe(true);
        expect(claimTelegraph(scene, p2, {})).toBe(true);
        expect(claimTelegraph({}, p1, {})).toBe(true);
    });

    it("a move already holding a slot keeps it", () => {
        const scene = {};
        const move = {};
        expect(claimTelegraph(scene, 1, move)).toBe(true);
        expect(claimTelegraph(scene, 1, move)).toBe(true);
        expect(claimTelegraph(scene, 1, {})).toBe(true);
    });
});
