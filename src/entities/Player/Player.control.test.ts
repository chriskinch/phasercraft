import { describe, expect, it, vi } from "vitest";
import { Events } from "phaser";
import Player from "./Player";
import PlayerBanes from "@entities/UI/PlayerBanes";
import { fakeClock } from "@entities/Effects/testEffects";
import store from "@store";

vi.mock("@services/sfx", () => ({ playSfx: vi.fn(() => true) }));

// Constructor-free Player on the real prototype with real PlayerBanes, faked at
// the body, movement and scene-event seams.
function setup() {
    const clock = fakeClock();
    const events = new Events.EventEmitter();
    const player = Object.create(Player.prototype) as Player;
    const movement = { cancel: vi.fn(), request: vi.fn(), follow: vi.fn(() => true) };
    Object.assign(player, {
        alive: true,
        stats: { speed: 100 },
        scene: { events, time: clock.clock },
        body: { immovable: false, speed: 0, setVelocity: vi.fn() },
        movement,
        idle: vi.fn(),
        walk: vi.fn(),
        refreshSpeed: vi.fn(),
    });
    const banes = new PlayerBanes({ time: { ...clock.clock, now: 0 } } as never, player);
    Object.assign(player, { banes });
    const stun = vi.fn();
    events.on("player:stun", stun);
    return { player, banes, clock, movement, stun };
}

describe("Player control states (#639)", () => {
    it("a stun stops the walk, emits player:stun once and blocks moves and attacks", () => {
        const { player, banes, movement, stun } = setup();
        banes.applyControl("stun", {}, 1000);
        banes.applyControl("stun", {}, 1000);

        expect(player.isStunned()).toBe(true);
        expect(movement.cancel).toHaveBeenCalledOnce();
        expect(stun).toHaveBeenCalledOnce();
        player.moveToWorldPoint({ x: 10, y: 10 });
        expect(movement.request).not.toHaveBeenCalled();
    });

    it("a root stops walking but is not a stun", () => {
        const { player, banes, movement, stun } = setup();
        banes.applyControl("root", {}, 1000);

        expect(player.isRooted()).toBe(true);
        expect(player.isStunned()).toBe(false);
        expect(movement.cancel).toHaveBeenCalledOnce();
        expect(stun).not.toHaveBeenCalled();
        player.moveToWorldPoint({ x: 10, y: 10 });
        expect(movement.request).not.toHaveBeenCalled();
    });

    it("frozen is a stun that holds the body immovable, restored when it ends", () => {
        const { player, banes, clock } = setup();
        banes.applyControl("frozen", {}, 1000);
        expect(player.isStunned()).toBe(true);
        expect(player.isFrozen()).toBe(true);
        expect(player.body.immovable).toBe(true);

        clock.expireAll();
        expect(player.isFrozen()).toBe(false);
        expect(player.body.immovable).toBe(false);
    });

    it("walks again once every source's control has ended", () => {
        const { player, banes, movement } = setup();
        const a = {};
        banes.applyControl("root", a, 1000);
        banes.applyControl("root", {}, 2000);
        banes.releaseControl("root", a);
        expect(player.isRooted()).toBe(true);

        banes.effects.remove({ id: "root" });
        player.moveToWorldPoint({ x: 10, y: 10 });
        expect(movement.request).toHaveBeenCalledOnce();
    });

    it("mirrors control states to the HUD, one entry per kind", () => {
        const { banes } = setup();
        banes.applyControl("root", {}, 1000);
        banes.applyControl("root", {}, 3000);
        banes.applyControl("stun", {}, 500);
        const mirror = store.getState().game.playerBanes;
        expect(mirror.map(({ kind, durationMs }) => [kind, durationMs])).toEqual([
            ["root", 3000],
            ["stun", 500],
        ]);
        banes.cleanup();
    });
});
