import { describe, it, expect, vi } from "vitest";
import { Events } from "phaser";
import Enemy from "@entities/Enemy/Enemy";
import { scaleAbilityForMiniboss } from "@config/enemyAbilities";
import type { AuraAbilityDef } from "@/types/game";
import { AURA_RING_TEXTURE, AURA_TEXT_TYPE, attachAura } from "./aura";

// Constructor-free Enemy on the real prototype in a fake scene: a real emitter
// for scene.events, a scene.time whose single looped timer the test fires by
// hand, and a player stub the aura measures against.

const def: AuraAbilityDef = { kind: "aura", radius: 100, damage: 15, intervalMs: 1000 };

interface TimerConfig {
    delay: number;
    loop: boolean;
    callback: () => void;
}

function makeWorld({ textureExists = true } = {}) {
    const events = new Events.EventEmitter();
    const timer = { remove: vi.fn() };
    const timers: TimerConfig[] = [];
    const graphics = {
        fillStyle: vi.fn().mockReturnThis(),
        fillCircle: vi.fn().mockReturnThis(),
        lineStyle: vi.fn().mockReturnThis(),
        strokeCircle: vi.fn().mockReturnThis(),
        generateTexture: vi.fn().mockReturnThis(),
        destroy: vi.fn(),
    };
    const ring = {
        scene: {} as object | undefined,
        setDisplaySize: vi.fn().mockReturnThis(),
        setTint: vi.fn().mockReturnThis(),
        setAlpha: vi.fn().mockReturnThis(),
        destroy: vi.fn(() => {
            ring.scene = undefined;
        }),
    };
    const player = {
        alive: true,
        x: 0,
        y: 0,
        takeDamage: vi.fn(),
        banes: { apply: vi.fn() },
    };
    const scene = {
        events,
        player,
        textures: { exists: vi.fn(() => textureExists) },
        make: { graphics: vi.fn(() => graphics) },
        add: { image: vi.fn(() => ring) },
        time: {
            addEvent: vi.fn((config: TimerConfig) => {
                timers.push(config);
                return timer;
            }),
        },
    };
    const enemy = Object.create(Enemy.prototype) as Enemy;
    Object.assign(enemy, { scene, alive: true, x: 0, y: 0, addAt: vi.fn() });
    const tick = () => timers[0]!.callback();
    return { enemy, scene, events, timer, timers, ring, graphics, player, tick };
}

describe("aura", () => {
    it("ticks on the scene clock at intervalMs, looped", () => {
        const { enemy, timers } = makeWorld();
        attachAura(enemy, def);

        expect(timers).toHaveLength(1);
        expect(timers[0]).toMatchObject({ delay: 1000, loop: true });
    });

    it("damages the player inside the radius, on each tick", () => {
        const { enemy, player, tick } = makeWorld();
        attachAura(enemy, def);
        player.x = 60;
        player.y = 80; // exactly 100 away: on the edge counts as inside

        tick();
        tick();

        expect(player.takeDamage).toHaveBeenCalledTimes(2);
        expect(player.takeDamage).toHaveBeenCalledWith(15, AURA_TEXT_TYPE);
    });

    it("does nothing while the player is outside the radius", () => {
        const { enemy, player, tick } = makeWorld();
        attachAura(enemy, { ...def, bane: { kind: "burn" } });
        player.x = 101;

        tick();

        expect(player.takeDamage).not.toHaveBeenCalled();
        expect(player.banes.apply).not.toHaveBeenCalled();
    });

    it("measures from where the enemy is now", () => {
        const { enemy, player, tick } = makeWorld();
        attachAura(enemy, def);
        player.x = 250;

        tick();
        enemy.x = 200;
        tick();

        expect(player.takeDamage).toHaveBeenCalledTimes(1);
    });

    it("applies its bane on each tick inside the radius", () => {
        const { enemy, player, tick } = makeWorld();
        attachAura(enemy, { ...def, bane: { kind: "burn" } });

        tick();

        expect(player.banes.apply).toHaveBeenCalledWith({ kind: "burn" });
    });

    it("does not hit a dead player", () => {
        const { enemy, player, tick } = makeWorld();
        attachAura(enemy, def);
        player.alive = false;

        tick();

        expect(player.takeDamage).not.toHaveBeenCalled();
    });

    it("stops on the enemy's death: timer, listener and ring released", () => {
        const { enemy, events, timer, ring, player, tick } = makeWorld();
        attachAura(enemy, def);

        events.emit("enemy:dead", {} as Enemy); // another enemy: ignored
        expect(timer.remove).not.toHaveBeenCalled();

        enemy.alive = false;
        events.emit("enemy:dead", enemy);
        tick();

        expect(timer.remove).toHaveBeenCalledTimes(1);
        expect(events.listenerCount("enemy:dead")).toBe(0);
        expect(ring.destroy).toHaveBeenCalledTimes(1);
        expect(player.takeDamage).not.toHaveBeenCalled();
    });

    it("stops ticking once the enemy is no longer alive, even unannounced", () => {
        const { enemy, timer, player, tick } = makeWorld();
        attachAura(enemy, def);
        enemy.alive = false;

        tick();

        expect(player.takeDamage).not.toHaveBeenCalled();
        expect(timer.remove).toHaveBeenCalledTimes(1);
    });

    it("cleanup is idempotent and leaves a ring its container already destroyed", () => {
        const { enemy, events, timer, ring } = makeWorld();
        const handle = attachAura(enemy, def);
        ring.scene = undefined;

        handle.cleanup();
        handle.cleanup();

        expect(handle.kind).toBe("aura");
        expect(timer.remove).toHaveBeenCalledTimes(1);
        expect(ring.destroy).not.toHaveBeenCalled();
        expect(events.listenerCount("enemy:dead")).toBe(0);
    });

    it("shows the ring as an Image sized to the radius, under the monster", () => {
        const { enemy, scene, ring } = makeWorld();
        attachAura(enemy, def);

        expect(scene.add.image).toHaveBeenCalledWith(0, 0, AURA_RING_TEXTURE);
        expect(ring.setDisplaySize).toHaveBeenCalledWith(200, 200);
        expect(enemy.addAt).toHaveBeenCalledWith(ring, 0);
        expect(scene.make.graphics).not.toHaveBeenCalled();
    });

    it("draws the shared ring texture once, then drops the Graphics", () => {
        const { enemy, scene, graphics } = makeWorld({ textureExists: false });
        attachAura(enemy, def);

        expect(scene.make.graphics).toHaveBeenCalledTimes(1);
        expect(graphics.generateTexture).toHaveBeenCalledWith(AURA_RING_TEXTURE, 128, 128);
        expect(graphics.destroy).toHaveBeenCalledTimes(1);
    });

    it("a miniboss aura reaches ×1.5 further", () => {
        const { enemy, player, ring, tick } = makeWorld();
        attachAura(enemy, scaleAbilityForMiniboss(def));
        player.x = 140; // outside 100, inside 150

        tick();

        expect(player.takeDamage).toHaveBeenCalledTimes(1);
        expect(ring.setDisplaySize).toHaveBeenCalledWith(300, 300);
    });
});

describe("aura on minions (#731)", () => {
    function withMinions(world: ReturnType<typeof makeWorld>) {
        const minions = [
            { x: 50, y: 0, alive: true, takeDamage: vi.fn(), banes: { apply: vi.fn() } },
            { x: 300, y: 0, alive: true, takeDamage: vi.fn(), banes: { apply: vi.fn() } },
        ];
        const allies = {
            within: vi.fn((from: { x: number; y: number }, radius: number) =>
                minions.filter((m) => Math.hypot(m.x - from.x, m.y - from.y) <= radius)
            ),
        };
        Object.assign(world.scene, { allies });
        return { minions, allies };
    }

    it("ticks damage and its bane on minions in the radius, not outside", () => {
        const world = makeWorld();
        const { minions, allies } = withMinions(world);
        attachAura(world.enemy, { ...def, bane: { kind: "slow" } });
        world.player.x = 500;

        world.tick();

        expect(allies.within).toHaveBeenCalledWith(world.enemy, 100);
        expect(minions[0]!.takeDamage).toHaveBeenCalledWith(15, AURA_TEXT_TYPE, world.enemy);
        expect(minions[0]!.banes.apply).toHaveBeenCalledWith({ kind: "slow" });
        expect(minions[1]!.takeDamage).not.toHaveBeenCalled();
        // The player, out of range, is untouched as before.
        expect(world.player.takeDamage).not.toHaveBeenCalled();
    });

    it("hits the player and minions alike when both are inside", () => {
        const world = makeWorld();
        const { minions } = withMinions(world);
        attachAura(world.enemy, def);

        world.tick();

        expect(world.player.takeDamage).toHaveBeenCalledWith(15, AURA_TEXT_TYPE);
        expect(minions[0]!.takeDamage).toHaveBeenCalledWith(15, AURA_TEXT_TYPE, world.enemy);
    });

    it("does not bane a minion the tick killed", () => {
        const world = makeWorld();
        const { minions } = withMinions(world);
        minions[0]!.takeDamage.mockImplementation(() => {
            minions[0]!.alive = false;
        });
        attachAura(world.enemy, { ...def, bane: { kind: "slow" } });

        world.tick();

        expect(minions[0]!.banes.apply).not.toHaveBeenCalled();
    });

    it("stops ticking minions once released", () => {
        const world = makeWorld();
        const { minions } = withMinions(world);
        const handle = attachAura(world.enemy, def);

        handle.cleanup();
        world.tick();

        expect(minions[0]!.takeDamage).not.toHaveBeenCalled();
    });
});
