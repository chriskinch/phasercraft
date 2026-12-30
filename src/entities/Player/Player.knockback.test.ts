import { describe, expect, it, vi } from "vitest";
import Player from "./Player";
import type Enemy from "@entities/Enemy/Enemy";
import { BRUTE_KNOCKBACK } from "@entities/Enemy/roles/roles";

vi.mock("@services/sfx", () => ({ playSfx: vi.fn() }));

// Brutes are hard to push back (#1174): the player's knockback is scaled by
// the target's knockback_mult.
const at = (x: number, y: number) => ({
    x,
    y,
    clone: () => ({ subtract: (p: { x: number; y: number }) => ({ x: x - p.x, y: y - p.y }) }),
});

function knock(knockback_mult: number): { x: number; y: number } {
    const player = Object.create(Player.prototype) as Player;
    Object.assign(player, {
        x: 0,
        y: 0,
        stats: { knockback: 100 },
        body: { position: at(0, 0) },
        weapon: { setAngle: vi.fn() },
    });
    const setVelocity = vi.fn();
    const target = {
        x: 30,
        y: 0,
        body: { setVelocity, position: at(30, 10) },
        isFrozen: () => false,
        knockback_mult,
    } as unknown as Enemy;
    player.positionWeapon(target);
    const [x, y] = setVelocity.mock.calls[0]!;
    return { x, y };
}

describe("Player knockback by role (#1174)", () => {
    it("pushes a brute BRUTE_KNOCKBACK times as far as a skirmisher", () => {
        const skirmisher = knock(1);
        const brute = knock(BRUTE_KNOCKBACK);
        expect(skirmisher.x).not.toBe(0);
        expect(brute.x).toBeCloseTo(skirmisher.x * BRUTE_KNOCKBACK);
        expect(brute.y).toBeCloseTo(skirmisher.y * BRUTE_KNOCKBACK);
    });
});
