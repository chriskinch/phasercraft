import { describe, expect, it, vi } from "vitest";
import type Player from "@entities/Player/Player";
import { createHitFxLab, type HitFxLabScene } from "./hitFxLab";

function setup() {
    const loop = { smoothStep: true };
    const events = { on: vi.fn(), off: vi.fn() };
    const banes = { applyControl: vi.fn(), apply: vi.fn(), effects: { apply: vi.fn() } };
    const player = { list: [], banes } as unknown as Player;
    const lab = createHitFxLab(
        { game: { loop }, events } as unknown as HitFxLabScene,
        () => player
    );
    return { lab, loop, events, banes };
}

describe("hit effects lab", () => {
    it("gives the player each kind of effect the way an enemy would", () => {
        const { lab, banes } = setup();
        lab.afflictPlayer("stun", 1.5);
        expect(banes.applyControl).toHaveBeenCalledWith("stun", expect.anything(), 1500);
        lab.afflictPlayer("burn", 2);
        expect(banes.apply).toHaveBeenCalledWith({ kind: "burn", durationMs: 2000 });
        lab.afflictPlayer("bleed", 1);
        expect(banes.effects.apply).toHaveBeenCalledWith(
            expect.objectContaining({ id: "bleed", durationMs: 1000 })
        );
    });

    it("runs effects in real time from the first one, until release", () => {
        const { lab, loop, events } = setup();
        expect(loop.smoothStep).toBe(true);
        lab.afflictPlayer("slow", 1);
        expect(loop.smoothStep).toBe(false);
        lab.release();
        lab.release();
        expect(loop.smoothStep).toBe(true);
        expect(events.off).toHaveBeenCalledWith("update", events.on.mock.calls[0]![1]);
    });

    it("leaves smoothing alone when a lab fight already turned it off", () => {
        const { lab, loop } = setup();
        loop.smoothStep = false;
        lab.afflictPlayer("slow", 1);
        lab.release();
        expect(loop.smoothStep).toBe(false);
    });
});
