import { describe, it, expect, vi, beforeEach } from "vitest";
import { Events } from "phaser";
import Enemy from "@entities/Enemy/Enemy";
import type { DeathBlastAbilityDef } from "@/types/game";
import { DEATH_BLAST_FUSE_MS, DEATH_BLAST_RING_KEY, attachDeathBlast } from "./deathBlast";
import { ENEMY_HIT_MINION } from "@entities/Minion/events";

vi.mock("@services/sfx", () => ({ playSfx: vi.fn() }));

// Constructor-free Enemies on the real prototype (own emitter from a real
// EventEmitter), in a fake scene whose clock advances by hand.

const def: DeathBlastAbilityDef = { kind: "deathBlast", radius: 100, damage: 2 };

interface FakeTimer {
    at: number;
    callback: () => void;
    removed: boolean;
    remove: () => void;
}

function makeScene() {
    let now = 0;
    const timers: FakeTimer[] = [];
    const tweens: { remove: ReturnType<typeof vi.fn> }[] = [];
    const rings: { destroy: ReturnType<typeof vi.fn> }[] = [];
    const textures = new Set<string>();
    const events = new Events.EventEmitter();
    const player = {
        x: 0,
        y: 0,
        alive: true,
        banes: { apply: vi.fn() },
    };
    const enemyList: Enemy[] = [];

    const scene = {
        events,
        player,
        enemies: { getChildren: () => enemyList },
        textures: {
            exists: (key: string) => textures.has(key),
        },
        make: {
            graphics: () => ({
                lineStyle: vi.fn(),
                strokeCircle: vi.fn(),
                generateTexture: (key: string) => textures.add(key),
                destroy: vi.fn(),
            }),
        },
        add: {
            image: vi.fn(() => {
                const ring = {
                    destroy: vi.fn(),
                    setScale: () => ring,
                    setDepth: () => ring,
                };
                rings.push(ring);
                return ring;
            }),
        },
        tweens: {
            add: vi.fn(() => {
                const tween = { remove: vi.fn() };
                tweens.push(tween);
                return tween;
            }),
        },
        time: {
            delayedCall: (delay: number, callback: () => void) => {
                const timer: FakeTimer = {
                    at: now + delay,
                    callback,
                    removed: false,
                    remove: () => {
                        timer.removed = true;
                    },
                };
                timers.push(timer);
                return timer;
            },
        },
    };

    const advance = (ms: number) => {
        now += ms;
        timers
            .filter((t) => !t.removed && t.at <= now)
            .forEach((t) => {
                t.removed = true;
                t.callback();
            });
    };

    return { scene, player, events, enemyList, timers, tweens, rings, advance };
}

type FakeScene = ReturnType<typeof makeScene>;

function makeEnemy(world: FakeScene, x: number, y: number, damage = 10) {
    const enemy = Object.create(Enemy.prototype) as Enemy;
    Object.assign(enemy, new Events.EventEmitter(), {
        scene: world.scene,
        scene_events: world.events,
        alive: true,
        x,
        y,
        stats: { damage },
        abilities: [],
    });
    enemy.hit = vi.fn();
    world.enemyList.push(enemy);
    return enemy;
}

// What Enemy.death() does to the group membership and liveness.
function kill(world: FakeScene, enemy: Enemy) {
    enemy.emit("enemy:dead", enemy);
    enemy.alive = false;
    world.enemyList.splice(world.enemyList.indexOf(enemy), 1);
}

describe("deathBlast", () => {
    let world: FakeScene;
    let onAttack: ReturnType<typeof vi.fn>;

    beforeEach(() => {
        world = makeScene();
        onAttack = vi.fn();
        world.events.on("enemy:attack", onAttack);
    });

    it("does nothing while the enemy lives", () => {
        const enemy = makeEnemy(world, 0, 0);
        attachDeathBlast(enemy, def);

        world.advance(5000);

        expect(world.scene.add.image).not.toHaveBeenCalled();
        expect(onAttack).not.toHaveBeenCalled();
    });

    it("shows a flashing ring on death and blasts only once the fuse runs out", () => {
        const enemy = makeEnemy(world, 0, 0);
        attachDeathBlast(enemy, def);

        kill(world, enemy);
        expect(world.scene.add.image).toHaveBeenCalledWith(0, 0, DEATH_BLAST_RING_KEY);
        expect(world.scene.tweens.add).toHaveBeenCalledTimes(1);

        world.advance(DEATH_BLAST_FUSE_MS - 1);
        expect(onAttack).not.toHaveBeenCalled();

        world.advance(1);
        expect(onAttack).toHaveBeenCalledTimes(1);
        expect(world.rings[0]!.destroy).toHaveBeenCalledTimes(1);
        expect(world.tweens[0]!.remove).toHaveBeenCalledTimes(1);
    });

    it("honours a custom fuse_ms", () => {
        const enemy = makeEnemy(world, 0, 0);
        attachDeathBlast(enemy, { ...def, fuse_ms: 200 });

        kill(world, enemy);
        world.advance(200);

        expect(onAttack).toHaveBeenCalledTimes(1);
    });

    it("damages the player and other enemies in radius, not those outside", () => {
        const enemy = makeEnemy(world, 0, 0, 10);
        const near = makeEnemy(world, 60, 80); // distance 100: on the edge
        const far = makeEnemy(world, 101, 0);
        attachDeathBlast(enemy, def);

        kill(world, enemy);
        world.advance(DEATH_BLAST_FUSE_MS);

        expect(onAttack).toHaveBeenCalledWith(20, "melee", enemy);
        expect(near.hit).toHaveBeenCalledWith({
            power: 20,
            by: { killer: "enemy", tags: ["death-blast"] },
        });
        expect(far.hit).not.toHaveBeenCalled();
        expect(enemy.hit).not.toHaveBeenCalled();
    });

    it("spares a player out of radius, and applies the bane to one caught", () => {
        const enemy = makeEnemy(world, 0, 0);
        attachDeathBlast(enemy, { ...def, bane: { kind: "poison" } });
        world.player.x = 150;

        kill(world, enemy);
        world.advance(DEATH_BLAST_FUSE_MS);
        expect(onAttack).not.toHaveBeenCalled();
        expect(world.player.banes.apply).not.toHaveBeenCalled();

        const second = makeEnemy(world, 150, 0);
        attachDeathBlast(second, { ...def, bane: { kind: "poison" } });
        kill(world, second);
        world.advance(DEATH_BLAST_FUSE_MS);
        expect(onAttack).toHaveBeenCalledTimes(1);
        expect(world.player.banes.apply).toHaveBeenCalledWith({ kind: "poison" });
    });

    it("does not hit a dead player", () => {
        const enemy = makeEnemy(world, 0, 0);
        attachDeathBlast(enemy, def);
        world.player.alive = false;

        kill(world, enemy);
        world.advance(DEATH_BLAST_FUSE_MS);

        expect(onAttack).not.toHaveBeenCalled();
    });

    it("never detonates twice, even if death is signalled again", () => {
        const enemy = makeEnemy(world, 0, 0);
        attachDeathBlast(enemy, def);

        kill(world, enemy);
        enemy.emit("enemy:dead", enemy);
        world.advance(DEATH_BLAST_FUSE_MS);
        enemy.emit("enemy:dead", enemy);
        world.advance(DEATH_BLAST_FUSE_MS * 2);

        expect(world.scene.add.image).toHaveBeenCalledTimes(1);
        expect(onAttack).toHaveBeenCalledTimes(1);
    });

    it("chains: a blast kill starts the next exploder's own fuse, never re-hitting the first", () => {
        const first = makeEnemy(world, 0, 0);
        const second = makeEnemy(world, 50, 0);
        attachDeathBlast(first, def);
        attachDeathBlast(second, def);

        kill(world, first);
        world.advance(DEATH_BLAST_FUSE_MS);
        expect(second.hit).toHaveBeenCalledTimes(1);
        // The hit only lowers health; the death comes on its next update.
        expect(world.timers.filter((t) => !t.removed)).toHaveLength(0);

        kill(world, second);
        world.advance(DEATH_BLAST_FUSE_MS);

        expect(onAttack).toHaveBeenCalledTimes(2);
        expect(first.hit).not.toHaveBeenCalled();
    });

    it("Enemy.cleanup mid-fuse (scene SHUTDOWN) cancels the blast and is idempotent", () => {
        const enemy = makeEnemy(world, 0, 0);
        enemy.abilities = [attachDeathBlast(enemy, def)];

        kill(world, enemy);
        enemy.cleanup();
        enemy.cleanup();
        world.advance(DEATH_BLAST_FUSE_MS * 2);

        expect(world.timers[0]!.removed).toBe(true);
        expect(world.tweens[0]!.remove).toHaveBeenCalledTimes(1);
        expect(world.rings[0]!.destroy).toHaveBeenCalledTimes(1);
        expect(onAttack).not.toHaveBeenCalled();
    });

    it("cleanup before death removes the death listener", () => {
        const enemy = makeEnemy(world, 0, 0);
        const handle = attachDeathBlast(enemy, def);

        handle.cleanup();
        kill(world, enemy);
        world.advance(DEATH_BLAST_FUSE_MS);

        expect(handle.kind).toBe("deathBlast");
        expect(enemy.listenerCount("enemy:dead")).toBe(0);
        expect(onAttack).not.toHaveBeenCalled();
    });

    it("draws the shared ring texture once", () => {
        const a = makeEnemy(world, 0, 0);
        const b = makeEnemy(world, 500, 500);
        attachDeathBlast(a, def);
        attachDeathBlast(b, def);
        const make = vi.spyOn(world.scene.make, "graphics");

        kill(world, a);
        kill(world, b);

        expect(make).toHaveBeenCalledTimes(1);
    });
});

describe("deathBlast on minions (#731)", () => {
    it("hits minions in radius (with its bane) and announces the hit, not those outside", () => {
        const world = makeScene();
        const minions = [
            { x: 40, y: 0, alive: true, hit: vi.fn(), banes: { apply: vi.fn() } },
            { x: 400, y: 0, alive: true, hit: vi.fn(), banes: { apply: vi.fn() } },
        ];
        const allies = {
            within: vi.fn((from: { x: number; y: number }, radius: number) =>
                minions.filter((m) => Math.hypot(m.x - from.x, m.y - from.y) <= radius)
            ),
        };
        Object.assign(world.scene, { allies });
        const onMinionHit = vi.fn();
        world.events.on(ENEMY_HIT_MINION, onMinionHit);
        world.player.x = 1000;
        const enemy = makeEnemy(world, 0, 0, 10);
        attachDeathBlast(enemy, { ...def, bane: { kind: "burn" } });

        kill(world, enemy);
        world.advance(DEATH_BLAST_FUSE_MS);

        expect(allies.within).toHaveBeenCalledWith({ x: 0, y: 0 }, 100);
        expect(minions[0]!.hit).toHaveBeenCalledWith(20, enemy);
        expect(minions[0]!.banes.apply).toHaveBeenCalledWith({ kind: "burn" });
        expect(onMinionHit).toHaveBeenCalledWith(20, "melee", enemy, minions[0]);
        expect(minions[1]!.hit).not.toHaveBeenCalled();
        expect(world.player.banes.apply).not.toHaveBeenCalled();
    });

    it("never goes off on minions once cleaned up mid-fuse", () => {
        const world = makeScene();
        const minion = { x: 10, y: 0, alive: true, hit: vi.fn(), banes: { apply: vi.fn() } };
        Object.assign(world.scene, { allies: { within: () => [minion] } });
        const enemy = makeEnemy(world, 0, 0);
        const handle = attachDeathBlast(enemy, def);

        kill(world, enemy);
        handle.cleanup();
        world.advance(DEATH_BLAST_FUSE_MS);

        expect(minion.hit).not.toHaveBeenCalled();
    });
});
