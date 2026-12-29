import { beforeEach, describe, expect, it, vi } from "vitest";
import Enemy from "./Enemy";
import { LEASH_CLOSE, LEASH_IDLE_MS, LEASH_SETTLE_MS } from "./packs";

// Pack alert and leash on the enemy (#1175). Constructor-free enemies on a
// hand-run clock; each advance lets every enemy act on alerts that fell due.

vi.mock("@entities/Weapons/Projectile", () => ({ default: vi.fn() }));
vi.mock("@services/sfx", () => ({ playSfx: vi.fn(() => true) }));

function world() {
    const time = { now: 0 };
    const enemies: Enemy[] = [];
    const scene = {
        time,
        player: { x: 0, y: 0 },
        events: { emit: vi.fn() },
    };
    const advance = (ms: number) => {
        // In 10ms frames, as update() would.
        for (let t = 0; t < ms; t += 10) {
            time.now += Math.min(10, ms - t);
            for (const enemy of enemies) enemy.wakeIfDue();
        }
    };
    const spawn = (x: number, pack: string | null, boss = false): Enemy => {
        const enemy = Object.create(Enemy.prototype) as Enemy;
        Object.assign(enemy, {
            scene,
            x,
            y: 0,
            home: { x, y: 0 },
            pack,
            alert_due: null,
            engaged_at: null,
            alive: true,
            active: true,
            state: "spawned",
            target: null,
            foe: null,
            states: { movement: "idle", attack: "primed" },
            active_group: { getChildren: () => enemies },
            body: { setAcceleration: vi.fn() },
        });
        if (boss) Object.defineProperty(enemy, "boss", { get: () => true });
        vi.spyOn(enemy, "setIdle").mockImplementation(() => {
            enemy.states.movement = "idle";
        });
        vi.spyOn(enemy, "setWandering").mockImplementation(() => {});
        vi.spyOn(enemy, "stopCircling").mockImplementation(() => {});
        enemies.push(enemy);
        return enemy;
    };
    return { time, scene, advance, spawn };
}

describe("Enemy pack alert", () => {
    let w: ReturnType<typeof world>;
    beforeEach(() => {
        w = world();
    });

    it("an enemy handed its target before its first chase starts the 8s clock then", () => {
        const enemy = w.spawn(0, null);
        w.time.now = 60_000;
        enemy.target = w.scene.player as never;
        enemy.setChasing();
        expect(enemy.engaged_at).toBe(60_000);
        expect(enemy.shouldGiveUp()).toBe(false);
    });

    it("a pulled enemy comes for the player from any distance", () => {
        const enemy = w.spawn(2000, "a");
        enemy.onPulled();
        expect(enemy.provoked).toBe(true);
        expect(enemy.isEngaged()).toBe(true);
        expect(enemy.target).toBe(w.scene.player);
        expect(enemy.isInAggroDistance()).toBe(true);
    });

    it("wakes its packmates after a 0.2-0.6s stagger, not before", () => {
        const struck = w.spawn(0, "a");
        const mates = [w.spawn(100, "a"), w.spawn(200, "a")];
        struck.onPulled();
        w.advance(150);
        for (const mate of mates) expect(mate.isEngaged()).toBe(false);
        w.advance(500);
        for (const mate of mates) {
            expect(mate.isEngaged()).toBe(true);
            expect(mate.engaged_at).toBeGreaterThanOrEqual(200);
            expect(mate.engaged_at).toBeLessThanOrEqual(650);
        }
    });

    it("doesn't chain: a woken packmate passes nothing on", () => {
        const struck = w.spawn(0, "a");
        w.spawn(250, "a");
        const end = w.spawn(500, "a");
        struck.onPulled();
        w.advance(2000);
        expect(end.isEngaged()).toBe(false);
    });

    it("an enemy of another pack close to the hit joins; sight alone doesn't reach it", () => {
        const struck = w.spawn(0, "a");
        const other = w.spawn(100, "b");
        struck.alertPack(false);
        w.advance(1000);
        expect(other.isEngaged()).toBe(false);
        struck.onPulled();
        w.advance(1000);
        expect(other.isEngaged()).toBe(true);
    });
});

describe("Enemy leash", () => {
    let w: ReturnType<typeof world>;
    beforeEach(() => {
        w = world();
    });

    it("gives up past 700px from its spawn or after 8s with no hit", () => {
        const far = w.spawn(0, null);
        far.onPulled();
        far.x = 750;
        expect(far.shouldGiveUp()).toBe(true);

        const idle = w.spawn(0, null);
        idle.onPulled();
        w.advance(LEASH_IDLE_MS - 100);
        expect(idle.shouldGiveUp()).toBe(false);
        w.advance(200);
        expect(idle.shouldGiveUp()).toBe(true);
    });

    it("within 150px of the player it keeps fighting past 8s with no hit; further out it still gives up", () => {
        const near = w.spawn(LEASH_CLOSE - 10, null);
        const far = w.spawn(LEASH_CLOSE + 50, null);
        near.onPulled();
        far.onPulled();
        // As update() measures it each frame.
        Object.assign(near, { distance_to_player: near.x });
        Object.assign(far, { distance_to_player: far.x });
        for (let t = 0; t < LEASH_IDLE_MS + 1000; t += 100) {
            w.advance(100);
            near.keepFightClock();
            far.keepFightClock();
        }
        expect(near.shouldGiveUp()).toBe(false);
        expect(far.shouldGiveUp()).toBe(true);
    });

    it("a miniboss never gives up", () => {
        const boss = w.spawn(0, null, true);
        boss.onPulled();
        boss.x = 1000;
        w.advance(LEASH_IDLE_MS * 2);
        expect(boss.shouldGiveUp()).toBe(false);
    });

    it("walking home it drops the player and takes no damage; home, it is at full health", () => {
        const enemy = w.spawn(0, null);
        const setValue = vi.fn();
        const adjustValue = vi.fn();
        Object.assign(enemy, {
            stats: { health_max: 60, speed: 50 },
            health: { setValue, adjustValue, getValue: () => 30 },
            movement: { request: vi.fn(), cancel: vi.fn(), target: null },
        });
        enemy.onPulled();
        enemy.startLeash();
        expect(enemy.isLeashing()).toBe(true);
        expect(enemy.isEngaged()).toBe(false);
        expect(enemy.target).toBeNull();
        expect(enemy.provoked).toBe(false);

        enemy.hit({ power: 20 });
        expect(adjustValue).not.toHaveBeenCalled();

        enemy.walkHome(16);
        expect(setValue).toHaveBeenCalledWith(60);
        // Healed, it stands a moment, still untouchable, then can be pulled again.
        expect(enemy.isLeashing()).toBe(true);
        w.advance(LEASH_SETTLE_MS);
        enemy.walkHome(16);
        expect(enemy.isLeashing()).toBe(false);
    });
});

describe("Enemy break off", () => {
    let w: ReturnType<typeof world>;
    beforeEach(() => {
        w = world();
    });

    const fighter = (x: number, role: string, share: number) => {
        const enemy = w.spawn(x, "a");
        const max = 100;
        Object.assign(enemy, {
            role,
            target: w.scene.player,
            leashing: false,
            health: { getValue: () => max * share, stats: { max } },
            aggro_radius: 250,
        });
        vi.spyOn(enemy, "releaseSlot").mockImplementation(() => {});
        vi.spyOn(enemy, "move").mockImplementation(() => {});
        return enemy;
    };

    it("a hurt skirmisher with a fighting packmate backs off for 3s, once", () => {
        const hurt = fighter(50, "skirmisher", 0.2);
        fighter(80, "brute", 1);
        expect(hurt.breakOff(1000)).toBe(true);
        expect(hurt.isBreakingOff()).toBe(true);
        expect(hurt.role_state).toBe("fleeing");
        // Backs away from the player (at 0,0), beyond its cover.
        const goal = vi.mocked(hurt.move).mock.calls[0]![0]!.target!;
        expect((goal as { x: number }).x).toBeGreaterThan(80);
        expect(hurt.breakOff(3900)).toBe(true);
        expect(hurt.breakOff(4000)).toBe(false);
        expect(hurt.isBreakingOff()).toBe(false);
        // Once per fight.
        expect(hurt.breakOff(5000)).toBe(false);
    });

    it("a hurt skirmisher with no packmate fighting keeps fighting", () => {
        const hurt = fighter(50, "skirmisher", 0.2);
        w.spawn(80, "a"); // asleep: no target
        expect(hurt.breakOff(1000)).toBe(false);
    });

    it("a hurt brute keeps fighting", () => {
        const hurt = fighter(50, "brute", 0.2);
        fighter(80, "brute", 1);
        expect(hurt.breakOff(1000)).toBe(false);
    });
});
