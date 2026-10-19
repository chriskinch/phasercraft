import { beforeEach, describe, expect, it, vi } from "vitest";
import { Events, Scenes } from "phaser";
import SummonBeast from "./SummonBeast";
import Minion from "@entities/Minion/Minion";
import store from "@store";
import { setAbilityState } from "@store/runtimeReducer";
import { spellDefDefaults } from "@/types/game";
import type Enemy from "@entities/Enemy/Enemy";

function make() {
    const events = new Events.EventEmitter();
    const counters: { value: number; getValue(): number; stop: ReturnType<typeof vi.fn> }[] = [];
    const scene = {
        events,
        time: { delayedCall: vi.fn(() => ({ remove: vi.fn() })) },
        tweens: {
            addCounter: vi.fn(() => {
                const counter = {
                    value: 0.01,
                    getValue() {
                        return this.value;
                    },
                    stop: vi.fn(),
                };
                counters.push(counter);
                return counter;
            }),
        },
        allies: { summon: vi.fn() },
    };
    const minion = new Events.EventEmitter();
    Object.assign(minion, {
        scene,
        alive: true,
        stats: { attack_power: 40, attack_speed: 2 },
        monster: { setTint: vi.fn() },
        focus: vi.fn(),
        dismiss: vi.fn(),
    });
    scene.allies.summon.mockReturnValue(minion);
    const resource = { name: "energy", adjustValue: vi.fn(), off: vi.fn(), getValue: () => 100 };
    const spell = Object.create(SummonBeast.prototype) as SummonBeast;
    Object.assign(spell, {
        ...spellDefDefaults("SummonBeast"),
        scene,
        player: {
            x: 20,
            y: 30,
            stats: { attack_power: 100, health_max: 200, attack_speed: 2 },
            resource,
        },
        slotState: "primary",
        level: 1,
        typedCost: 40,
        hasAnimation: false,
        button: {
            swapIcon: vi.fn(),
            hideCooldown: vi.fn(),
            showCooldown: vi.fn(),
            setCooldownText: vi.fn(),
            cleanup: vi.fn(),
        },
    });
    spell.applyLevel();
    return { spell, scene, resource, minion: minion as unknown as Minion, counters };
}

describe("SummonBeast", () => {
    beforeEach(() => {
        store.dispatch(setAbilityState({ spell: "SummonBeast", state: "primary" }));
    });
    it("summons at the player with medium cost and parks its 30s cooldown behind Command", () => {
        const { spell, scene, resource } = make();
        spell.castSpell();
        expect(scene.allies.summon).toHaveBeenCalledWith(
            expect.objectContaining({
                cap: 1,
                duration: null,
                mode: "defend",
                stats: {
                    attack_power: 40,
                    health_max: 400,
                    attack_speed: 2,
                    speed: 110,
                    range: 40,
                },
            }),
            spell.player
        );
        expect(resource.adjustValue).toHaveBeenCalledWith(-40);
        expect(scene.tweens.addCounter).toHaveBeenCalledWith(
            expect.objectContaining({ duration: 30000 })
        );
        expect(spell.slotState).toBe("alternate");
        expect(store.getState().runtime.abilityStates.SummonBeast).toBe("alternate");
        expect(spell.icon_name).toBe("icon_0034_command-beast");
        expect(spell.targetKind).toBe("remote-enemy");
        expect(spell.castRange).toBeUndefined();
        expect(spell.checkCooldown()).toBe(true);
        expect(spell.cooldown).toBe(5);
    });

    it("Command redirects, costs a small amount, buffs, and has a 5s cooldown", () => {
        const { spell, scene, resource, minion } = make();
        spell.castSpell();
        const target = { alive: true, monster: {} } as Enemy;
        spell.castSpell(target);
        expect(minion.focus).toHaveBeenCalledWith(target);
        expect(resource.adjustValue).toHaveBeenLastCalledWith(-10);
        expect(minion.stats.attack_power).toBeCloseTo(46);
        expect(minion.stats.attack_speed).toBeCloseTo(1.7);
        expect(scene.time.delayedCall).toHaveBeenCalledWith(
            3000,
            expect.any(Function),
            [],
            spell.pet
        );
        expect(scene.tweens.addCounter).toHaveBeenLastCalledWith(
            expect.objectContaining({ duration: 5000 })
        );
        expect(spell.slotState).toBe("alternate");
    });

    it("clearing a primed command disengages without charging or starting a cooldown", () => {
        const { spell, minion, scene, resource } = make();
        spell.castSpell();
        resource.adjustValue.mockClear();
        scene.tweens.addCounter.mockClear();
        minion.target = { alive: true } as Enemy;
        minion.provoker = minion.target;
        spell.onTargetCleared();
        expect(minion.focus).toHaveBeenLastCalledWith(null);
        expect(minion.target).toBeNull();
        expect(minion.provoker).toBeNull();
        expect(resource.adjustValue).not.toHaveBeenCalled();
        expect(scene.tweens.addCounter).not.toHaveBeenCalled();
        expect(spell.slotState).toBe("alternate");
    });

    it.each([1, 2, 3] as const)("L%s scales duration, buff and snapshotted stat share", (level) => {
        const { spell, scene } = make();
        spell.setLevel(level);
        spell.effect();
        const definition = scene.allies.summon.mock.calls[0][0];
        expect(definition.stats.attack_power).toBeCloseTo([40, 50, 60][level - 1]);
        expect(definition.stats.health_max).toBe(400);
        expect(spell.duration).toBe([3, 3.75, 4.5][level - 1]);
        expect(spell.buff).toBeCloseTo([0.15, 0.195, 0.24][level - 1]);
        spell.setLevel(1);
        expect(spell.duration).toBe(3);
        expect(spell.buff).toBe(0.15);
        // Living pet stats stay at summon-time values even when the slot levels.
        expect(definition.stats.attack_power).toBeCloseTo([40, 50, 60][level - 1]);
    });

    it("death restores Summon with the original cooldown, without starting another", () => {
        const { spell, minion, counters, scene } = make();
        spell.castSpell();
        const summonCooldown = counters[0];
        spell.castSpell({ alive: true, monster: {} } as Enemy);
        minion.alive = false;
        minion.emit("minion:dead");
        expect(spell.slotState).toBe("primary");
        expect(store.getState().runtime.abilityStates.SummonBeast).toBeUndefined();
        expect(spell.pet).toBeUndefined();
        expect(spell.cooldownTimer).toBe(summonCooldown);
        expect(spell.targetKind).toBe("none");
        expect(spell.checkCooldown()).toBe(false);
        expect(counters[1].stop).toHaveBeenCalledOnce();
        expect(scene.tweens.addCounter).toHaveBeenCalledTimes(2);
        summonCooldown.value = 30;
        expect(spell.checkCooldown()).toBe(true);
    });

    it("a summon cooldown finishing keeps Command until the pet is gone", () => {
        const { spell, minion, counters } = make();
        spell.castSpell();
        counters[0].value = 30;
        expect(spell.slotState).toBe("alternate");
        minion.emit("minion:dead");
        expect(spell.slotState).toBe("primary");
        expect(store.getState().runtime.abilityStates.SummonBeast).toBeUndefined();
        expect(spell.checkCooldown()).toBe(true);
    });

    it("does not switch when the allied group refuses a summon", () => {
        const { spell, scene } = make();
        scene.allies.summon.mockReturnValue(null);
        spell.effect();
        expect(spell.pet).toBeUndefined();
        expect(spell.slotState).toBe("primary");
        expect(store.getState().runtime.abilityStates.SummonBeast).toBeUndefined();
    });

    it("cleanup removes pet listeners/buff, dismisses the living pet and stops the parked cooldown", () => {
        const { spell, minion, scene, counters } = make();
        spell.castSpell();
        spell.castSpell({ alive: true, monster: {} } as Enemy);
        const timer = scene.time.delayedCall.mock.results[0].value;
        spell.cleanup();
        spell.cleanup();
        scene.events.emit(Scenes.Events.SHUTDOWN);
        minion.emit("minion:dead");
        expect(minion.stats.attack_power).toBe(40);
        expect(timer.remove).toHaveBeenCalledOnce();
        expect(minion.dismiss).toHaveBeenCalledOnce();
        expect(minion.listenerCount("minion:dead")).toBe(0);
        expect(counters[0].stop).toHaveBeenCalledOnce();
        expect(counters[1].stop).toHaveBeenCalledOnce();
        expect(spell.pet).toBeUndefined();
        expect(store.getState().runtime.abilityStates.SummonBeast).toBeUndefined();
    });
});
