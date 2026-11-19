import { describe, it, expect, vi, beforeEach } from "vitest";
import Enemy from "./Enemy";
import Projectile from "@entities/Weapons/Projectile";
import { ENEMY_HIT_MINION } from "@entities/Minion/events";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Events, Time } from "phaser";
import Banes from "@entities/UI/Banes";
import { attachEffects } from "@entities/Effects/testEffects";
import { PLAYER_DAMAGE_DEALT, WEAPON_SOURCE } from "./events";
import type { PlayerDamageEvent } from "./events";
import Player from "@entities/Player/Player";
import Minion from "@entities/Minion/Minion";
import Fireball from "@entities/Spells/Fireball";
import Miasma from "@entities/Spells/Miasma";
import SanguinePact from "@entities/Spells/SanguinePact";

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

        const opts = ProjectileMock.mock.calls[0]![0];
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

describe("playerDamage", () => {
    function makeEnemy(hp = 100, absorb = 0) {
        const events = new Events.EventEmitter();
        const enemy = Object.create(Enemy.prototype) as Enemy;
        let health = hp;
        let shield = absorb;
        const adjustValue = vi.fn((adj: number) => {
            if (adj < 0) {
                const taken = Math.min(shield, -adj);
                shield -= taken;
                adj += taken;
            }
            health = Math.max(0, health + adj);
        });
        Object.assign(enemy, {
            alive: true,
            x: 0,
            y: 0,
            scene_events: events,
            health: { getValue: () => health, adjustValue },
        });
        const emitted: PlayerDamageEvent<Enemy>[] = [];
        events.on(PLAYER_DAMAGE_DEALT, (event: PlayerDamageEvent<Enemy>) => emitted.push(event));
        return { enemy, events, emitted, adjustValue };
    }

    describe("Enemy.hit PLAYER_DAMAGE_DEALT", () => {
        it("emits once per player hit with the health it removed", () => {
            const { enemy, emitted, adjustValue } = makeEnemy(100);
            enemy.hit({ power: 30, type: "magic", crit: true, source: WEAPON_SOURCE });
            expect(adjustValue).toHaveBeenCalledExactlyOnceWith(-30, "magic", true);
            expect(emitted).toEqual([
                {
                    target: enemy,
                    amount: 30,
                    power: 30,
                    type: "magic",
                    crit: true,
                    source: WEAPON_SOURCE,
                },
            ]);
        });

        it("caps amount at the health left and excludes absorbed damage", () => {
            const overkill = makeEnemy(20);
            overkill.enemy.hit({ power: 50, source: WEAPON_SOURCE });
            expect(overkill.emitted.map((e) => [e.amount, e.power])).toEqual([[20, 50]]);

            const shielded = makeEnemy(100, 15);
            shielded.enemy.hit({ power: 40, source: WEAPON_SOURCE });
            expect(shielded.emitted.map((e) => e.amount)).toEqual([25]);
        });

        it("defaults to an unnamed spell, physical, no crit", () => {
            const { enemy, emitted } = makeEnemy();
            enemy.hit({ power: 5 });
            expect(emitted[0]).toMatchObject({
                type: "physical",
                crit: false,
                source: { kind: "spell" },
            });
        });

        it("emits for player and minion credit but never for enemy credit", () => {
            const { enemy, emitted } = makeEnemy(1000);
            enemy.hit({ power: 5, by: { killer: "player", tags: ["burn"] } });
            enemy.hit({ power: 5, by: { killer: "minion", tags: [] } });
            enemy.hit({ power: 5, by: { killer: "enemy", tags: ["death-blast"] } });
            expect(emitted).toHaveLength(2);
            expect(emitted[1]!.source).toEqual({ kind: "minion" });
        });

        it.each([
            [20, 0, 50, 20],
            [100, 15, 40, 25],
            [100, 40, 40, 0],
            [100, 0, 0, 0],
        ])("reports actual minion damage at %i HP with %i shield", (hp, shield, power, amount) => {
            const { enemy, emitted } = makeEnemy(hp, shield);
            enemy.hit({ power, by: { killer: "minion", tags: [] } });
            expect(emitted).toEqual([
                expect.objectContaining({ amount, power, source: { kind: "minion" } }),
            ]);
        });
    });

    describe("player damage paths", () => {
        function attacker(ranged: boolean) {
            const player = Object.create(Player.prototype) as Player;
            Object.assign(player, {
                x: 0,
                y: 0,
                stats: { attack_power: 10, attack_speed: 1, critical_chance: 0 },
                attack_projectile: ranged ? { key: "arrow", frame: 0, speed: 500 } : undefined,
                weapon: { swoosh: vi.fn() },
                banes: { modify: <T>(stats: T) => stats },
                positionWeapon: vi.fn(),
                scene: { time: { addEvent: vi.fn() }, events: { emit: vi.fn() } },
            });
            return player;
        }

        it.each([false, true])("weapon hit (ranged: %s) emits once as weapon", (ranged) => {
            const { enemy, emitted } = makeEnemy();
            vi.mocked(Projectile).mockClear();
            attacker(ranged).attack(enemy);
            if (ranged) vi.mocked(Projectile).mock.calls[0]![0].onImpact(enemy as never);
            expect(emitted).toEqual([
                expect.objectContaining({ amount: 10, crit: false, source: WEAPON_SOURCE }),
            ]);
        });

        it("spell hit emits once as a spell with its id", () => {
            const { enemy, emitted, adjustValue } = makeEnemy();
            const spell = Object.create(Fireball.prototype) as Fireball;
            Object.assign(spell, {
                type: "magic",
                spellType: "Fireball",
                setValue: () => ({ amount: 40, crit: true }),
            });
            spell.effect(enemy);
            expect(adjustValue).toHaveBeenCalledExactlyOnceWith(-40, "magic", true);
            expect(emitted).toEqual([
                expect.objectContaining({
                    amount: 40,
                    crit: true,
                    source: { kind: "spell", id: "Fireball" },
                }),
            ]);
        });

        it.each(["player", "minion"] as const)(
            "%s DoT ticks emit once each; enemy ticks never",
            (source) => {
                const { enemy, events, emitted } = makeEnemy(1000);
                const sys = { events: new Events.EventEmitter(), game: { loop: { time: 0 } } };
                const clock = new Time.Clock({ sys } as unknown as ConstructorParameters<
                    typeof Time.Clock
                >[0]);
                Object.assign(enemy, { scene_events: events });
                attachEffects(enemy, clock as never);
                const dots = new Banes({} as never, enemy);
                dots.applyDot({ kind: "burn", source });
                dots.applyDot({ kind: "poison", source: "enemy" });
                let now = 0;
                for (; now < 1000; now += 50) {
                    clock.preUpdate();
                    clock.update(now + 50, 50);
                }
                expect(emitted.length).toBeGreaterThan(0);
                for (const event of emitted) {
                    expect(event).toMatchObject({
                        type: "burn",
                        source: { kind: "dot", id: "burn" },
                    });
                }
                const burnTicks = 1000 / 500;
                expect(emitted).toHaveLength(burnTicks);
                dots.clearDots();
            }
        );

        it.each(["player", "minion"] as const)("Miasma's bonus emits for %s DoTs", (source) => {
            const { enemy, emitted } = makeEnemy(1000);
            const spell = Object.create(Miasma.prototype) as Miasma;
            Object.assign(spell, { spellType: "Miasma", clouds: [{ x: 0, y: 0 }], radius: 100 });
            spell.onDotTick({ target: enemy, kind: "burn", source, damage: 20 });
            spell.onDotTick({ target: enemy, kind: "burn", source: "enemy", damage: 20 });
            expect(emitted).toEqual([
                expect.objectContaining({ source: { kind: "spell", id: "Miasma" } }),
            ]);
        });

        it.each([false, true])("minion attack (ranged: %s) emits once on impact", (ranged) => {
            const { enemy, emitted, adjustValue } = makeEnemy();
            const minion = Object.create(Minion.prototype) as Minion;
            const onHit = vi.fn();
            Object.assign(minion, {
                x: 0,
                y: 0,
                stats: { attack_power: 12, attack_speed: 1 },
                banes: { modify: <T>(stats: T) => stats },
                combat_type: ranged ? "ranged" : "melee",
                projectile: ranged ? { key: "bolt", speed: 300 } : undefined,
                weapon: { setAngle: vi.fn(), swoosh: vi.fn() },
                scene: { time: { delayedCall: vi.fn() } },
                onHit,
            });
            vi.mocked(Projectile).mockClear();
            minion.attack(enemy);
            if (ranged) {
                expect(emitted).toEqual([]);
                vi.mocked(Projectile).mock.calls[0]![0].onImpact(enemy as never);
            }
            expect(adjustValue).toHaveBeenCalledOnce();
            expect(emitted).toEqual([
                expect.objectContaining({ amount: 12, source: { kind: "minion" } }),
            ]);
            expect(onHit).toHaveBeenCalledExactlyOnceWith(enemy, minion);
        });

        it("minions cannot trigger effects by hitting a dead target", () => {
            const { enemy, emitted, adjustValue } = makeEnemy();
            enemy.alive = false;
            const minion = Object.create(Minion.prototype) as Minion;
            minion.land(enemy, 12);
            expect(adjustValue).not.toHaveBeenCalled();
            expect(emitted).toEqual([]);
        });

        it("minion damage heals the owner through an active Sanguine Pact", () => {
            const { enemy, events } = makeEnemy(100, 5);
            const spell = Object.create(SanguinePact.prototype) as SanguinePact;
            let hp = 100;
            const health = {
                getValue: () => hp,
                adjustValue: vi.fn((amount: number) => (hp += amount)),
            };
            Object.assign(spell, {
                duration: 10,
                player: {
                    health,
                    boons: { addEffect: vi.fn(), contains: () => false },
                    hero: { setTint: vi.fn(), clearTint: vi.fn() },
                },
                scene: { events, time: { addEvent: vi.fn() } },
            });
            spell.effect();
            expect(hp).toBe(80);
            const minion = Object.create(Minion.prototype) as Minion;
            minion.land(enemy, 20);
            expect(hp).toBe(83); // 20% of 15 health removed, after the shield.
            spell.clearEffect();
            minion.land(enemy, 20);
            expect(hp).toBe(83);
        });
    });

    // Regression guard: a spell that damages an enemy's health directly would
    // skip Enemy.hit and the event. Player-owned health (costs) is exempt.
    describe("no spell bypasses Enemy.hit", () => {
        it("has no direct negative enemy health adjustments in src/entities/Spells", () => {
            const dir = join(dirname(fileURLToPath(import.meta.url)), "..", "Spells");
            const offenders = readdirSync(dir)
                .filter((file) => file.endsWith(".ts") && !file.includes(".test."))
                .filter((file) => {
                    const source = readFileSync(join(dir, file), "utf8");
                    return /(?<!player)\.health\.adjustValue\(\s*-/.test(source);
                });
            expect(offenders).toEqual([]);
        });
    });
});
