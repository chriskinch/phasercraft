import { Events } from "phaser";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Player from "./Player";
import { PLAYER_WEAPON_ATTACK, type PlayerWeaponAttack } from "./events";
import Projectile from "@entities/Weapons/Projectile";
import { WEAPON_SOURCE } from "@entities/Enemy/events";
import Spell from "@entities/Spells/Spell";
import type Enemy from "@entities/Enemy/Enemy";

vi.mock("@entities/Weapons/Projectile", () => ({ default: vi.fn() }));
vi.mock("@services/sfx", () => ({ playSfx: vi.fn() }));

beforeEach(() => vi.mocked(Projectile).mockClear());

function attacker(ranged = false, critical = false) {
    const player = Object.create(Player.prototype) as Player;
    const events = new Events.EventEmitter();
    Object.assign(player, {
        x: 0,
        y: 0,
        stats: { attack_power: 100, attack_speed: 1 },
        banes: { modify: <T>(stats: T) => stats },
        weapon: { swoosh: vi.fn() },
        positionWeapon: vi.fn(),
        isCritical: () => critical,
        scene: { events, time: { addEvent: vi.fn() } },
        attack_projectile: ranged ? { key: "bolt", speed: 500 } : undefined,
    });
    const target = { hit: vi.fn() } as unknown as Enemy;
    return { player, events, target };
}

describe("Player weapon attack hook (#766)", () => {
    it.each([false, true])("preserves unmodified attacks (ranged=%s)", (ranged) => {
        const { player, target } = attacker(ranged);
        player.attack(target);
        if (ranged) {
            expect(target.hit).not.toHaveBeenCalled();
            vi.mocked(Projectile).mock.calls[0]![0].onImpact(target);
        }
        expect(target.hit).toHaveBeenCalledExactlyOnceWith({
            power: 100,
            crit: false,
            source: WEAPON_SOURCE,
        });
    });

    it("preserves ordinary critical attacks", () => {
        const { player, target } = attacker(false, true);
        player.attack(target);
        expect(target.hit).toHaveBeenCalledWith({ power: 150, crit: true, source: WEAPON_SOURCE });
    });

    it.each([false, true])("consumes on existing player:attack timing (ranged=%s)", (ranged) => {
        const { player, target, events } = attacker(ranged);
        const empower = vi.fn((attack: PlayerWeaponAttack) => {
            expect(attack.player).toBe(player);
            expect(attack.target).toBe(target);
            expect(target.hit).not.toHaveBeenCalled();
            attack.crit = true;
            attack.damageMultiplier = 1.15;
        });
        const consume = vi.fn((source: Player) => {
            expect(source).toBe(player);
            if (ranged) {
                expect(Projectile).toHaveBeenCalledOnce();
                expect(target.hit).not.toHaveBeenCalled();
            } else {
                expect(target.hit).toHaveBeenCalledOnce();
            }
            events.off(PLAYER_WEAPON_ATTACK, empower);
        });
        events.on(PLAYER_WEAPON_ATTACK, empower);
        events.once("player:attack", consume);
        player.attack(target);
        expect(consume).toHaveBeenCalledOnce();
        if (ranged) vi.mocked(Projectile).mock.calls[0]![0].onImpact(target);
        expect(vi.mocked(target.hit).mock.calls[0]![0].power).toBeCloseTo(172.5);
        expect(vi.mocked(target.hit).mock.calls[0]![0].crit).toBe(true);
        vi.mocked(target.hit).mockClear();
        player.attack(target);
        if (ranged) vi.mocked(Projectile).mock.calls[1]![0].onImpact(target);
        expect(target.hit).toHaveBeenLastCalledWith({
            power: 100,
            crit: false,
            source: WEAPON_SOURCE,
        });
        expect(empower).toHaveBeenCalledOnce();
        expect(player.stats.attack_power).toBe(100);
    });

    it("does not empower or consume on spell damage calculation", () => {
        const { player, target, events } = attacker();
        const empower = vi.fn((attack: PlayerWeaponAttack) => {
            attack.crit = true;
            attack.damageMultiplier = 1.15;
        });
        const consume = vi.fn(() => events.off(PLAYER_WEAPON_ATTACK, empower));
        events.on(PLAYER_WEAPON_ATTACK, empower);
        events.once("player:attack", consume);
        const spell = Object.assign(Object.create(Spell.prototype) as Spell, { player });
        const before = spell.setValue({ base: 40, key: "magic_power" });
        expect(empower).not.toHaveBeenCalled();
        expect(consume).not.toHaveBeenCalled();
        expect(before.crit).toBe(false);
        player.attack(target);
        expect(consume).toHaveBeenCalledOnce();
        expect(spell.setValue({ base: 40, key: "magic_power" })).toEqual(before);
    });

    it("keeps ranged launch snapshots after payload mutation and another attack", () => {
        const { player, target, events } = attacker(true);
        let payload: PlayerWeaponAttack | undefined;
        const empower = (attack: PlayerWeaponAttack) => {
            payload = attack;
            attack.crit = true;
            attack.damageMultiplier *= 1.15;
        };
        events.on(PLAYER_WEAPON_ATTACK, empower);
        events.once("player:attack", () => events.off(PLAYER_WEAPON_ATTACK, empower));
        player.attack(target);
        const empoweredImpact = vi.mocked(Projectile).mock.calls[0]![0].onImpact;
        payload!.crit = false;
        payload!.damageMultiplier = 0;
        player.attack(target);
        const normalImpact = vi.mocked(Projectile).mock.calls[1]![0].onImpact;
        normalImpact(target);
        empoweredImpact(target);
        expect(vi.mocked(target.hit).mock.calls[0]![0].power).toBe(100);
        expect(vi.mocked(target.hit).mock.calls[1]![0].power).toBeCloseTo(172.5);
        expect(vi.mocked(target.hit).mock.calls[1]![0].crit).toBe(true);
    });

    it("allows an owner to remove its hook on expiry without changing the next attack", () => {
        const { player, target, events } = attacker();
        const empower = vi.fn((attack: PlayerWeaponAttack) => {
            attack.crit = true;
        });
        events.on(PLAYER_WEAPON_ATTACK, empower);
        events.off(PLAYER_WEAPON_ATTACK, empower);
        events.off(PLAYER_WEAPON_ATTACK, empower);
        player.attack(target);
        expect(empower).not.toHaveBeenCalled();
        expect(target.hit).toHaveBeenCalledWith({ power: 100, crit: false, source: WEAPON_SOURCE });
    });
});
