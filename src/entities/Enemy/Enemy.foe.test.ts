import { describe, it, expect, vi, beforeEach } from "vitest";
import Enemy from "./Enemy";
import Projectile from "@entities/Weapons/Projectile";
import { ENEMY_HIT_MINION } from "@entities/Minion/events";

// Enemies attack minions they see before the player (#731). Constructor-free
// fake on the real prototype; the allied group is stubbed at its `nearest`
// seam, and Projectile at the module seam.

vi.mock("@entities/Weapons/Projectile", () => ({ default: vi.fn() }));
vi.mock("@services/sfx", () => ({ playSfx: vi.fn(() => true) }));

const ProjectileMock = vi.mocked(Projectile);

interface FakeMinion {
    x: number;
    y: number;
    alive: boolean;
    hit: ReturnType<typeof vi.fn>;
}

function makeMinion(x: number, y: number): FakeMinion {
    return { x, y, alive: true, hit: vi.fn() };
}

function setup({ allies = true, playerAt = { x: 0, y: 1000 } } = {}) {
    const minions: FakeMinion[] = [];
    const player = { ...playerAt };
    const scene = {
        player,
        events: { emit: vi.fn() },
        time: { addEvent: vi.fn(() => ({ remove: vi.fn() })) },
        add: { sprite: vi.fn() },
        allies: allies
            ? {
                  nearest: vi.fn((from: { x: number; y: number }, radius: number) => {
                      let best: { minion: FakeMinion; distance: number } | null = null;
                      for (const minion of minions) {
                          const distance = Math.hypot(minion.x - from.x, minion.y - from.y);
                          if (
                              minion.alive &&
                              distance <= radius &&
                              (!best || distance < best.distance)
                          )
                              best = { minion, distance };
                      }
                      return best;
                  }),
              }
            : undefined,
    };
    const enemy = Object.create(Enemy.prototype) as Enemy;
    Object.assign(enemy, {
        scene,
        x: 0,
        y: 0,
        aggro_radius: 250,
        attack_radius: 40,
        combat_type: "melee",
        target: null,
        foe: null,
        distance_to_foe: Infinity,
        stats: { damage: 9, attack_speed: 1 },
        states: { movement: "idle", attack: "primed" },
        weapon: { setAngle: vi.fn(), swoosh: vi.fn() },
        body: { setAcceleration: vi.fn() },
    });
    const setIdle = vi.spyOn(enemy, "setIdle").mockImplementation(() => {});
    const setWandering = vi.spyOn(enemy, "setWandering").mockImplementation(() => {});
    const sense = () => {
        enemy.distance_to_player = Math.hypot(player.x - enemy.x, player.y - enemy.y);
        enemy.updateFoe(scene as never);
    };
    return { enemy, scene, player, minions, sense, setIdle, setWandering };
}

describe("Enemy minion targeting", () => {
    beforeEach(() => ProjectileMock.mockClear());

    it("is inert with no allied group: the player stays the only target", () => {
        const { enemy, sense } = setup({ allies: false, playerAt: { x: 0, y: 100 } });
        sense();
        expect(enemy.foe).toBeNull();
        expect(enemy.distanceToTarget()).toBe(100);
        expect(enemy.isInAggroDistance()).toBe(true);
    });

    it("is inert with an empty allied group", () => {
        const { enemy, scene, sense } = setup({ playerAt: { x: 0, y: 100 } });
        sense();
        expect(scene.allies!.nearest).toHaveBeenCalledWith(enemy, 250);
        expect(enemy.foe).toBeNull();
        expect(enemy.distanceToTarget()).toBe(100);
    });

    it("targets a minion it sees before the player, and chases it", () => {
        const { enemy, minions, sense } = setup();
        const minion = makeMinion(0, 200);
        minions.push(minion);

        sense();

        expect(enemy.foe).toBe(minion);
        expect(enemy.distanceToTarget()).toBe(200);
        expect(enemy.isInAggroDistance()).toBe(true);
        enemy.setChasing();
        expect(enemy.target).toBe(minion);
        expect(enemy.states.movement).toBe("chasing");
    });

    it("keeps the player once it is after them", () => {
        const { enemy, minions, player, sense } = setup({ playerAt: { x: 0, y: 100 } });
        sense();
        enemy.setChasing();
        expect(enemy.target).toBe(player);

        minions.push(makeMinion(0, 10));
        sense();
        expect(enemy.foe).toBeNull();
        expect(enemy.target).toBe(player);
    });

    it("seeing both at once, picks the nearer; a tie goes to the player", () => {
        const near = setup({ playerAt: { x: 0, y: 100 } });
        near.minions.push(makeMinion(0, 50));
        near.sense();
        expect(near.enemy.foe).toBe(near.minions[0]);

        const far = setup({ playerAt: { x: 0, y: 100 } });
        far.minions.push(makeMinion(0, 150));
        far.sense();
        expect(far.enemy.foe).toBeNull();

        const tie = setup({ playerAt: { x: 0, y: 100 } });
        tie.minions.push(makeMinion(100, 0));
        tie.sense();
        expect(tie.enemy.foe).toBeNull();
    });

    it("drops a dead foe and settles back to idle, then can see the player", () => {
        const { enemy, minions, player, sense, setIdle, setWandering } = setup();
        const minion = makeMinion(0, 200);
        minions.push(minion);
        sense();
        enemy.setChasing();

        minion.alive = false;
        player.y = 100;
        sense();

        expect(enemy.foe).toBeNull();
        expect(enemy.target).toBeNull();
        expect(setIdle).toHaveBeenCalled();
        expect(setWandering).toHaveBeenCalled();
        expect(enemy.distanceToTarget()).toBe(100);
    });

    it("drops a foe that leaves its aggro radius", () => {
        const { enemy, minions, sense } = setup();
        const minion = makeMinion(0, 200);
        minions.push(minion);
        sense();
        enemy.setChasing();

        minion.y = 400;
        sense();
        expect(enemy.foe).toBeNull();
        expect(enemy.target).toBeNull();
    });

    it("melee: hits the minion foe directly, not the player", () => {
        const { enemy, scene, minions, sense } = setup();
        const minion = makeMinion(0, 30);
        minions.push(minion);
        sense();

        enemy.attack();

        expect(minion.hit).toHaveBeenCalledWith(9, enemy);
        expect(scene.events.emit).toHaveBeenCalledWith(ENEMY_HIT_MINION, 9, "melee", enemy, minion);
        expect(enemy.weapon.swoosh).toHaveBeenCalled();
        expect(scene.events.emit).not.toHaveBeenCalledWith(
            "enemy:attack",
            expect.anything(),
            expect.anything(),
            expect.anything()
        );
    });

    it("ranged: the bolt homes on the minion and hits it on impact", () => {
        const { enemy, scene, minions, sense } = setup();
        Object.assign(enemy, { combat_type: "ranged" });
        const minion = makeMinion(0, 30);
        minions.push(minion);
        sense();
        const burst = vi.spyOn(enemy, "impactBurst").mockImplementation(() => {});

        enemy.attack();

        const opts = ProjectileMock.mock.calls[0][0];
        expect(opts.target).toBe(minion);
        opts.onImpact(minion);
        expect(minion.hit).toHaveBeenCalledWith(9, enemy);
        expect(burst).toHaveBeenCalledWith(minion);
        expect(scene.events.emit).toHaveBeenCalledTimes(1);
        expect(scene.events.emit).toHaveBeenCalledWith(
            ENEMY_HIT_MINION,
            9,
            "ranged",
            enemy,
            minion
        );
    });

    it("without a foe, attacks still go to the player as enemy:attack", () => {
        const { enemy, scene, sense } = setup({ playerAt: { x: 0, y: 30 } });
        sense();
        enemy.attack();
        expect(scene.events.emit).toHaveBeenCalledWith("enemy:attack", 9, "melee", enemy);
    });

    it("cleanup drops the foe", () => {
        const { enemy, minions, sense } = setup();
        minions.push(makeMinion(0, 30));
        sense();
        Object.assign(enemy, {
            banes: { timers: {}, clearDots: () => {} },
            abilities: [],
            scene_events: { off: vi.fn() },
        });
        enemy.cleanup();
        expect(enemy.foe).toBeNull();
    });
});
