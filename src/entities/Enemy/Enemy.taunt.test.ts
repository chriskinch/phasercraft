import { describe, expect, it, vi } from "vitest";
import Enemy from "./Enemy";
import Effects from "@entities/Effects/Effects";
import { fakeClock } from "@entities/Effects/testEffects";
import type Minion from "@entities/Minion/Minion";

// Taunt (Primal Bond, #958): a `taunt` effect sourced by a minion makes the
// enemy fight that minion at any distance, over the player and its own foe,
// until the taunt ends or the minion is gone. Constructor-free Enemy with real
// Effects on a hand-fired clock; minions are plain points.

vi.mock("@entities/Weapons/Projectile", () => ({ default: vi.fn() }));
vi.mock("@services/sfx", () => ({ playSfx: vi.fn(() => true) }));

type FakeMinion = Minion & { x: number; y: number; alive: boolean };
const minionAt = (x: number, y: number) => ({ x, y, alive: true }) as FakeMinion;

function setup({ playerAt = { x: 0, y: 100 }, ccMult = 1 } = {}) {
    const { clock, timers } = fakeClock();
    const player = { ...playerAt };
    const minions: FakeMinion[] = [];
    const scene = {
        player,
        events: { emit: vi.fn() },
        allies: {
            nearest: vi.fn((from: { x: number; y: number }, radius: number) => {
                let best: { minion: FakeMinion; distance: number } | null = null;
                for (const minion of minions) {
                    const distance = Math.hypot(minion.x - from.x, minion.y - from.y);
                    if (minion.alive && distance <= radius && (!best || distance < best.distance))
                        best = { minion, distance };
                }
                return best;
            }),
        },
    };
    const enemy = Object.create(Enemy.prototype) as Enemy;
    Object.assign(enemy, {
        scene,
        x: 0,
        y: 0,
        aggro_radius: 250,
        target: null,
        foe: null,
        taunted_by: null,
        distance_to_foe: Infinity,
        states: { movement: "idle", attack: "primed" },
        body: { setAcceleration: vi.fn() },
    });
    const effects = new Effects(clock as never, () => {}, { ccDurationMult: () => ccMult });
    Object.assign(enemy, { effects });
    const setIdle = vi.spyOn(enemy, "setIdle").mockImplementation(() => {});
    vi.spyOn(enemy, "setWandering").mockImplementation(() => {});
    const sense = () => {
        enemy.distance_to_player = Math.hypot(player.x - enemy.x, player.y - enemy.y);
        enemy.updateFoe(scene as never);
    };
    const taunt = (minion: FakeMinion, durationMs = 4000) =>
        effects.apply({ id: "taunt", source: minion, durationMs });
    return { enemy, effects, timers, player, minions, sense, taunt, setIdle };
}

describe("Enemy taunt", () => {
    it("leaves the player to fight its taunter, even when already after the player", () => {
        const { enemy, player, sense, taunt } = setup();
        sense();
        enemy.setChasing();
        expect(enemy.target).toBe(player);

        const beast = minionAt(0, 60);
        taunt(beast);
        sense();
        expect(enemy.taunter()).toBe(beast);
        expect(enemy.foe).toBe(beast);
        expect(enemy.target).toBe(beast);
        expect(enemy.distanceToTarget()).toBe(60);
    });

    it("chases its taunter from beyond its aggro radius", () => {
        const { enemy, sense, taunt } = setup();
        taunt(minionAt(0, 600));
        sense();
        expect(enemy.distanceToTarget()).toBe(600);
        expect(enemy.isInAggroDistance()).toBe(true);
    });

    it("follows the nearer of two taunting beasts", () => {
        const { enemy, sense, taunt } = setup();
        const far = minionAt(0, 200);
        const near = minionAt(0, 80);
        taunt(far);
        taunt(near);
        sense();
        expect(enemy.foe).toBe(near);
    });

    it("never targets a taunter that has died: it drops it and settles to idle", () => {
        const { enemy, sense, taunt, setIdle } = setup({ playerAt: { x: 0, y: 1000 } });
        const beast = minionAt(0, 600);
        taunt(beast);
        sense();
        beast.alive = false;
        sense();
        expect(enemy.taunter()).toBeNull();
        expect(enemy.foe).toBeNull();
        expect(enemy.target).toBeNull();
        expect(setIdle).toHaveBeenCalled();
        expect(enemy.isInAggroDistance()).toBe(false);
    });

    it("returns to the usual foe rules when the taunt ends", () => {
        const { enemy, effects, timers, sense, taunt } = setup({ playerAt: { x: 0, y: 1000 } });
        const beast = minionAt(0, 600);
        taunt(beast);
        sense();
        timers[0]!.callback();
        expect(effects.has("taunt")).toBe(false);
        sense();
        // Out of its aggro radius, the beast is dropped as any other foe.
        expect(enemy.taunted_by).toBeNull();
        expect(enemy.foe).toBeNull();
        expect(enemy.isInAggroDistance()).toBe(false);
    });

    it("is a CC: boss resistance halves its duration", () => {
        const normal = setup();
        normal.taunt(minionAt(0, 60));
        expect(normal.timers[0]!.delay).toBe(4000);
        const boss = setup({ ccMult: 0.5 });
        boss.taunt(minionAt(0, 60));
        expect(boss.timers[0]!.delay).toBe(2000);
        expect(boss.effects.timed({ id: "taunt" })[0]!.durationMs).toBe(2000);
    });

    it("is inert with no taunt: the usual minion foe rules apply", () => {
        const { enemy, minions, sense } = setup({ playerAt: { x: 0, y: 1000 } });
        const minion = minionAt(0, 100);
        minions.push(minion);
        sense();
        expect(enemy.taunter()).toBeNull();
        expect(enemy.foe).toBe(minion);
    });
});
