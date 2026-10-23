import { describe, it, expect, vi } from "vitest";
import AscensionBoss, { createBossAnimations } from "./AscensionBoss";

// Constructor-free boss on the real prototype: cleanup() must release the nuke
// as well as everything Enemy.cleanup() releases.

function makeBoss() {
    const boss = Object.create(AscensionBoss.prototype) as AscensionBoss;
    const nuke = { update: vi.fn(), cleanup: vi.fn() };
    const scene_events = { off: vi.fn() };
    const wander = { remove: vi.fn() };
    const collider = { destroy: vi.fn() };
    Object.assign(boss, {
        nuke,
        scene_events,
        wandering_looped_timer: wander,
        swing: null,
        circling: null,
        banes: { timers: {}, clearDots: () => {} },
        abilities: [],
        player_collider: collider,
    });
    return { boss, nuke, scene_events, wander, collider };
}

describe("AscensionBoss.cleanup", () => {
    it("releases the nuke, its timers, its collider and its scene listeners", () => {
        const { boss, nuke, scene_events, wander, collider } = makeBoss();

        boss.cleanup();

        expect(nuke.cleanup).toHaveBeenCalledTimes(1);
        expect(wander.remove).toHaveBeenCalled();
        expect(collider.destroy).toHaveBeenCalledTimes(1);
        expect(scene_events.off).toHaveBeenCalledWith("pointerdown:game", boss.deselect, boss);
    });

    it("is idempotent", () => {
        const { boss, nuke, collider } = makeBoss();

        boss.cleanup();
        boss.cleanup();

        expect(nuke.cleanup).toHaveBeenCalledTimes(1);
        expect(collider.destroy).toHaveBeenCalledTimes(1);
    });
});

describe("createBossAnimations", () => {
    it("registers idle, walk and death once, in the player-sheet layout", () => {
        const created = new Set<string>();
        const anims = {
            exists: vi.fn((key: string) => created.has(key)),
            create: vi.fn((config: { key: string }) => created.add(config.key)),
            generateFrameNumbers: vi.fn((_key: string, range: object) => range),
        };
        const scene = { anims } as unknown as Parameters<typeof createBossAnimations>[0];

        createBossAnimations(scene);
        createBossAnimations(scene);

        expect(anims.create).toHaveBeenCalledTimes(4);
        expect([...created].sort()).toEqual([
            "ascension-boss-death",
            "ascension-boss-idle",
            "ascension-boss-left-down",
            "ascension-boss-right-up",
        ]);
        expect(anims.generateFrameNumbers).toHaveBeenCalledWith("ascension-boss", {
            start: 12,
            end: 15,
        });
    });
});
