import { describe, it, expect, vi } from "vitest";
import { Geom } from "phaser";
import SiphonSoul from "./SiphonSoul";
import type { SpellOptions } from "@/types/game";

// Regression: the Occultist crashed on entering a biome. Biomes build the
// player's abilities (the town passes `abilities: []`), and SiphonSoul's
// constructor referenced the `Phaser` global — which the ESM build Vite
// bundles never defines — throwing `ReferenceError: Phaser is not defined`.
//
// Mocked at the entity seam: the Spell base (a Phaser Sprite that wires up
// buttons, animations and scene listeners) is replaced with a plain class
// that just applies the config, so only SiphonSoul's own constructor runs.
vi.mock("./Spell", () => ({
    default: class {
        constructor(config: Record<string, unknown>) {
            Object.assign(this, config);
        }
    },
}));

describe("SiphonSoul constructor", () => {
    it("builds without relying on a global Phaser namespace", () => {
        expect((globalThis as { Phaser?: unknown }).Phaser).toBeUndefined();

        // centre() is the player's body centre, below the sprite origin at 2x.
        const player = {
            x: 12,
            y: 34,
            centre: () => ({ x: 12, y: 50 }),
            stats: { magic_power: 60 },
        };
        const spell = new SiphonSoul({ player } as unknown as SpellOptions);

        expect(spell.deathZone).toBeInstanceOf(Geom.Circle);
        expect(spell.deathZone.x).toBe(12);
        expect(spell.deathZone.y).toBe(50);
        expect(spell.deathZone.radius).toBe(20);
        expect(spell.power).toBe(6);
    });
});

it("keeps Siphon emission on a moving boss and attraction at the player after root expiry", () => {
    let releaseRoot: () => void = () => {};
    const target = {
        x: 300,
        y: 400,
        cc_duration_mult: 0.5,
        body: { setMaxVelocity: vi.fn(), checkCollision: { none: false } },
        monster: { anims: { pause: vi.fn(), resume: vi.fn() } },
    };
    const playerCentre = { x: 120, y: 180 };
    const player = {
        centre: () => playerCentre,
        stats: { magic_power: 60 },
        body: { setMaxVelocity: vi.fn() },
        idle: vi.fn(),
    };
    const well = { x: 0, y: 0 };
    // Only the documented emitter seam is mocked. Its transform stays fixed;
    // startFollow controls where new particles appear in that local space.
    const emitter = {
        x: target.x,
        y: target.y,
        follow: null as typeof target | null,
        followOffset: { x: 0, y: 0 },
        startFollow: vi.fn((follow: typeof target, x: number, y: number) => {
            emitter.follow = follow;
            emitter.followOffset = { x, y };
        }),
        createGravityWell: vi.fn((config: { x: number; y: number }) => {
            Object.assign(well, config);
            return well;
        }),
        onParticleEmit: vi.fn(),
        onParticleDeath: vi.fn(),
    };
    const scene = {
        time: {
            delayedCall: vi.fn(
                (_delay: number, callback: () => void, _args: unknown[], scope: unknown) => {
                    releaseRoot = () => callback.call(scope);
                    return { remove: vi.fn() };
                }
            ),
        },
        add: { particles: vi.fn(() => emitter) },
        events: { on: vi.fn() },
    };
    const spell = new SiphonSoul({ player, scene } as unknown as SpellOptions);
    spell.setValue = vi.fn(() => ({ amount: 20, crit: false }));
    spell.effect(target as unknown as Parameters<SiphonSoul["effect"]>[0]);
    spell.setParticles();

    expect(scene.time.delayedCall.mock.calls[0][0]).toBe(2500);
    releaseRoot();
    expect(target.body.checkCollision.none).toBe(false);
    target.x += 80;
    target.y -= 40;
    playerCentre.x += 10;
    playerCentre.y += 20;
    spell.updateGravityWellPosition();

    // New particles still originate at the boss in world coordinates.
    expect(emitter.x + emitter.follow!.x + emitter.followOffset.x).toBe(target.x);
    expect(emitter.y + emitter.follow!.y + emitter.followOffset.y).toBe(target.y);
    // The destination and world-space death zone agree at the player's centre.
    expect(emitter.x + well.x).toBe(playerCentre.x);
    expect(emitter.y + well.y).toBe(playerCentre.y);
    expect(spell.deathZone.x).toBe(playerCentre.x);
    expect(spell.deathZone.y).toBe(playerCentre.y);
    // Existing particles keep their world positions when the boss moves.
    expect([emitter.x, emitter.y]).toEqual([300, 400]);
    expect(player.body.setMaxVelocity).toHaveBeenCalledExactlyOnceWith(0, 0);
});
