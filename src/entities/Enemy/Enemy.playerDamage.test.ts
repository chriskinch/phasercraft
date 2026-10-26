import { describe, it, expect, vi } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Events, Time } from "phaser";
import Enemy from "./Enemy";
import EnemyDots from "./EnemyDots";
import { PLAYER_DAMAGE_DEALT, WEAPON_SOURCE } from "./events";
import type { PlayerDamageEvent } from "./events";
import Player from "@entities/Player/Player";
import Minion from "@entities/Minion/Minion";
import Fireball from "@entities/Spells/Fireball";
import Miasma from "@entities/Spells/Miasma";
import Projectile from "@entities/Weapons/Projectile";

// PLAYER_DAMAGE_DEALT (#704): every damage path from the player emits exactly
// once, through the real Enemy.hit on a constructor-free fake (AGENTS.md seam).
vi.mock("@entities/Weapons/Projectile", () => ({ default: vi.fn() }));
vi.mock("@services/sfx", () => ({ playSfx: vi.fn(() => true) }));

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

    it("emits for player credit but never for minion or enemy credit", () => {
        const { enemy, emitted } = makeEnemy(1000);
        enemy.hit({ power: 5, by: { killer: "player", tags: ["burn"] } });
        enemy.hit({ power: 5, by: { killer: "minion", tags: [] } });
        enemy.hit({ power: 5, by: { killer: "enemy", tags: ["death-blast"] } });
        expect(emitted).toHaveLength(1);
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
        if (ranged) vi.mocked(Projectile).mock.calls[0][0].onImpact(enemy as never);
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

    it("player DoT ticks emit once each as dot; enemy DoT ticks never", () => {
        const { enemy, events, emitted } = makeEnemy(1000);
        const sys = { events: new Events.EventEmitter(), game: { loop: { time: 0 } } };
        const clock = new Time.Clock({ sys } as unknown as ConstructorParameters<
            typeof Time.Clock
        >[0]);
        const dots = new EnemyDots(clock, events, enemy);
        dots.apply({ kind: "burn", source: "player" });
        dots.apply({ kind: "poison", source: "enemy" });
        let now = 0;
        for (; now < 1000; now += 50) {
            clock.preUpdate();
            clock.update(now + 50, 50);
        }
        expect(emitted.length).toBeGreaterThan(0);
        for (const event of emitted) {
            expect(event).toMatchObject({ type: "burn", source: { kind: "dot", id: "burn" } });
        }
        const burnTicks = 1000 / 500;
        expect(emitted).toHaveLength(burnTicks);
        dots.clear();
    });

    it("Miasma's DoT bonus emits as Miasma only when the tick is the player's", () => {
        const { enemy, emitted } = makeEnemy(1000);
        const spell = Object.create(Miasma.prototype) as Miasma;
        Object.assign(spell, { spellType: "Miasma", clouds: [{ x: 0, y: 0 }], radius: 100 });
        spell.onDotTick({ target: enemy, kind: "burn", source: "player", damage: 20 });
        spell.onDotTick({ target: enemy, kind: "burn", source: "enemy", damage: 20 });
        expect(emitted).toEqual([
            expect.objectContaining({ source: { kind: "spell", id: "Miasma" } }),
        ]);
    });

    it("minion hits never emit player damage", () => {
        const { enemy, emitted, adjustValue } = makeEnemy();
        const minion = Object.create(Minion.prototype) as Minion;
        minion.land(enemy, 12);
        expect(adjustValue).toHaveBeenCalledOnce();
        expect(emitted).toEqual([]);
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
