import { describe, expect, it, vi } from "vitest";
import { Events, GameObjects, Scenes } from "phaser";
import RangerPet, { rangerPetDefinition, RANGER_PET_TINT } from "./RangerPet";
import Minion from "./Minion";
import type Enemy from "@entities/Enemy/Enemy";

function make() {
    const minion = new Events.EventEmitter();
    const events = new Events.EventEmitter();
    const delayedCall = vi.fn(
        (_delay: number, cb: () => void, _args: unknown[], scope: unknown) => ({
            remove: vi.fn(),
            fire: () => cb.call(scope),
        })
    );
    const monster = { setTint: vi.fn() };
    Object.assign(minion, {
        scene: { events, time: { delayedCall } },
        monster,
        alive: true,
        stats: { attack_power: 40, health_max: 80, attack_speed: 2, speed: 110, range: 40 },
        target: { alive: true },
        provoker: { alive: true },
        focus: vi.fn(),
    });
    const entity = minion as unknown as Minion;
    const onGone = vi.fn();
    const pet = new RangerPet(entity, onGone);
    return { pet, minion: entity, events, delayedCall, onGone, monster };
}
const enemy = () => ({ alive: true }) as Enemy;

describe("RangerPet", () => {
    it("snapshots shared player stats, with defensive unlimited boar configuration", () => {
        const stats = { attack_power: 100, health_max: 200, attack_speed: 1.5, speed: 100 };
        const definition = rangerPetDefinition(stats, 0.5);
        stats.attack_power = 500;
        expect(definition).toMatchObject({
            source: "SummonBeast",
            key: "boar",
            cap: 1,
            duration: null,
            mode: "defend",
            combat_type: "melee",
            sprite_scale: 2,
            stats: { attack_power: 50, health_max: 400, attack_speed: 1.5, range: 40 },
        });
        expect(definition.stats.speed).toBeCloseTo(110);
        const { monster } = make();
        expect(monster.setTint).toHaveBeenCalledWith(RANGER_PET_TINT);
    });

    it.each([0, 60, 160])("moves 10%% faster than a player at %i speed", (speed) => {
        expect(rangerPetDefinition({ speed }, 0.5).stats.speed).toBeCloseTo(speed * 1.1);
    });

    it("uses the player's fallback speed when speed is absent", () => {
        expect(rangerPetDefinition({}, 0.5).stats.speed).toBeCloseTo(66);
    });

    it("regenerates twice the ranger's health at the same interval, snapshotted on summon", () => {
        const stats = { health_regen_value: 17, health_regen_rate: 0.75 };
        const definition = rangerPetDefinition(stats, 0.4);
        stats.health_regen_value = 50;
        expect(definition.stats.health_regen_value).toBe(34);
        expect(definition.stats.health_regen_rate).toBe(0.75);
    });

    it("redirects the pet and boosts AP / attack interval until scene-clock expiry", () => {
        const { pet, minion, delayedCall } = make();
        const target = enemy();
        pet.command(target, 0.15, 3);
        expect(minion.target).toBeNull();
        expect(minion.provoker).toBeNull();
        expect(minion.focus).toHaveBeenCalledWith(target);
        expect(minion.stats.attack_power).toBeCloseTo(46);
        expect(minion.stats.attack_speed).toBeCloseTo(1.7);
        expect(delayedCall.mock.calls[0]![0]).toBe(3000);
        delayedCall.mock.results[0]!.value.fire();
        expect(minion.stats.attack_power).toBe(40);
        expect(minion.stats.attack_speed).toBe(2);
        expect(pet.timer).toBeUndefined();
    });

    it("releases focus, current target and provoker so defensive AI follows again", () => {
        const { pet, minion } = make();
        pet.command(enemy(), 0.15, 3);
        minion.target = enemy();
        minion.provoker = enemy();
        pet.disengage();
        expect(minion.focus).toHaveBeenLastCalledWith(null);
        expect(minion.target).toBeNull();
        expect(minion.provoker).toBeNull();
        const scene = { player: { x: 0, y: 0 } } as Parameters<Minion["pickTarget"]>[0];
        Object.assign(minion, { focused: null, mode: "defend", leash_radius: 500 });
        expect(Minion.prototype.pickTarget.call(minion, scene)).toBeNull();
    });

    it("refreshes without stacking and ignores dead targets/pets", () => {
        const { pet, minion, delayedCall } = make();
        pet.command(enemy(), 0.15, 3);
        const first = delayedCall.mock.results[0]!.value;
        pet.command(enemy(), 0.24, 4.5);
        expect(first.remove).toHaveBeenCalledOnce();
        expect(minion.stats.attack_power).toBeCloseTo(49.6);
        expect(minion.stats.attack_speed).toBeCloseTo(1.52);
        pet.command({ alive: false } as Enemy, 0.15, 3);
        minion.alive = false;
        pet.command(enemy(), 0.15, 3);
        expect(delayedCall).toHaveBeenCalledTimes(2);
    });

    it.each(["minion:dead", GameObjects.Events.DESTROY])(
        "%s restores stats and signals gone once",
        (event) => {
            const { pet, minion, delayedCall, events, onGone } = make();
            pet.command(enemy(), 0.15, 3);
            minion.emit(event);
            minion.emit(event);
            pet.cleanup();
            expect(minion.stats.attack_power).toBe(40);
            expect(minion.stats.attack_speed).toBe(2);
            expect(delayedCall.mock.results[0]!.value.remove).toHaveBeenCalledOnce();
            expect(onGone).toHaveBeenCalledOnce();
            expect(minion.listenerCount("minion:dead")).toBe(0);
            expect(minion.listenerCount(GameObjects.Events.DESTROY)).toBe(0);
            expect(events.listenerCount(Scenes.Events.SHUTDOWN)).toBe(0);
        }
    );

    it("shutdown removes the buff/timer and all listeners, idempotently", () => {
        const { pet, minion, delayedCall, events, onGone } = make();
        pet.command(enemy(), 0.15, 3);
        events.emit(Scenes.Events.SHUTDOWN);
        pet.cleanup();
        minion.emit("minion:dead");
        expect(delayedCall.mock.results[0]!.value.remove).toHaveBeenCalledOnce();
        expect(minion.stats.attack_power).toBe(40);
        expect(minion.stats.attack_speed).toBe(2);
        expect(onGone).not.toHaveBeenCalled();
        expect(minion.eventNames()).toEqual([]);
        expect(events.eventNames()).toEqual([]);
    });
});
