import { beforeEach, describe, expect, it, vi } from "vitest";
import { Events, Scenes } from "phaser";
import SummonBeast, { BEAST_SPAWN_SPACING } from "./SummonBeast";
import Minion from "@entities/Minion/Minion";
import { applySummonAugments } from "@entities/Minion/minionAugments";
import store from "@store";
import { setAbilityState } from "@store/runtimeReducer";
import { AUGMENT_PARAMS } from "@/lib/augments";
import { resolvePassives } from "@/lib/passives";
import { spellPreview, summonBeastPack } from "@/lib/spellValues";
import { spellDefDefaults } from "@/types/game";
import type { SpellType } from "@/types/game";
import type { PlayerName } from "@entities/Player/AssignClass";
import type { AugmentId } from "@/types/augments";
import type { MinionSummon } from "@entities/Minion/Allies";
import type Enemy from "@entities/Enemy/Enemy";

// Pack Leader (#957, docs/specs/passives.md → Legendary): one Summon Beast
// cast raises 2 beasts, each at 60% of a lone beast's attack power and max
// health; Command applies to every beast. Phaser is mocked at the entity seam:
// the scene's allied group is a stub handing out fake minions, and the active
// augments are the test's, read through the real Spell hook.

let active: AugmentId[] = [];
vi.mock("@helpers/playerAugments", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@helpers/playerAugments")>()),
    playerAugments: () => active,
}));

type FakeMinion = Minion & Events.EventEmitter;

function make() {
    const events = new Events.EventEmitter();
    const counters: { value: number; getValue(): number; stop: ReturnType<typeof vi.fn> }[] = [];
    const scene = {
        events,
        time: { delayedCall: vi.fn(() => ({ remove: vi.fn() })) },
        tweens: {
            addCounter: vi.fn(() => {
                const counter = { value: 0, getValue: () => counter.value, stop: vi.fn() };
                counters.push(counter);
                return counter;
            }),
        },
        allies: { summon: vi.fn() },
    };
    const minions: FakeMinion[] = [];
    scene.allies.summon.mockImplementation((definition: MinionSummon) => {
        const minion = new Events.EventEmitter();
        Object.assign(minion, {
            scene,
            alive: true,
            stats: { ...definition.stats },
            monster: { setTint: vi.fn() },
            health: {
                stats: { max: definition.stats.health_max },
                getValue: () => definition.stats.health_max,
                adjustValue: vi.fn(),
            },
            focus: vi.fn(),
            dismiss: vi.fn(() => Object.assign(minion, { alive: false })),
        });
        minions.push(minion as FakeMinion);
        return minion;
    });
    const resource = { name: "mana", adjustValue: vi.fn(), off: vi.fn(), getValue: () => 100 };
    const spell = Object.create(SummonBeast.prototype) as SummonBeast;
    Object.assign(spell, {
        ...spellDefDefaults("SummonBeast"),
        scene,
        player: {
            x: 20,
            y: 30,
            stats: {
                attack_power: 100,
                health_max: 200,
                health_regen_value: 10,
                health_regen_rate: 1,
                attack_speed: 2,
                speed: 160,
            },
            resource,
        },
        slotState: "primary",
        pets: [],
        level: 1,
        typedCost: 75,
        hasAnimation: false,
        enabled: true,
        button: {
            setEnabled: vi.fn(),
            setEvents: vi.fn(),
            out: vi.fn(),
            swapIcon: vi.fn(),
            hideCooldown: vi.fn(),
            showCooldown: vi.fn(),
            setCooldownText: vi.fn(),
            cleanup: vi.fn(),
        },
    });
    spell.applyLevel();
    const summoned = () =>
        scene.allies.summon.mock.calls.map(
            (call) => call as [MinionSummon, { x: number; y: number }]
        );
    return { spell, scene, counters, minions, summoned };
}

const target = () => ({ alive: true, monster: {} }) as Enemy;

beforeEach(() => {
    active = [];
    store.dispatch(setAbilityState({ spell: "SummonBeast", state: "primary" }));
});

describe("Pack Leader", () => {
    it("summons one full-stat beast at the player when inactive", () => {
        const { spell, summoned, minions } = make();
        spell.castSpell();
        expect(summoned()).toHaveLength(1);
        const [[definition, at]] = summoned() as [[MinionSummon, { x: number; y: number }]];
        expect(definition.cap).toBe(1);
        expect(definition.stats).toMatchObject({ attack_power: 40, health_max: 400 });
        expect(at).toEqual({ x: 20, y: 30 });
        expect(spell.pets.map((pet) => pet.minion)).toEqual(minions);
    });

    it("summons 2 beasts from one cast, each at 60% stats, side by side, for one cost", () => {
        active = ["packLeader"];
        const { spell, summoned, minions } = make();
        spell.castSpell();
        const calls = summoned();
        expect(calls).toHaveLength(AUGMENT_PARAMS.packLeader.beasts);
        for (const [definition] of calls) {
            // The cap is the pack, so the second beast never replaces the first.
            expect(definition.cap).toBe(2);
            expect(definition.stats.attack_power).toBeCloseTo(40 * 0.6);
            expect(definition.stats.health_max).toBeCloseTo(400 * 0.6);
            // Speed, reach, regen and attack interval are left alone.
            expect(definition.stats).toMatchObject({
                attack_speed: 2,
                health_regen_value: 20,
                range: 40,
            });
        }
        expect(calls.map(([, at]) => at)).toEqual([
            { x: 20 - BEAST_SPAWN_SPACING / 2, y: 30 },
            { x: 20 + BEAST_SPAWN_SPACING / 2, y: 30 },
        ]);
        expect(spell.pets.map((pet) => pet.minion)).toEqual(minions);
        expect(spell.player.resource.adjustValue).toHaveBeenCalledOnce();
        expect(spell.slotState).toBe("alternate");
    });

    it("stacks with Rootbound per beast (60% × 1.2), as the summon hook applies it", () => {
        active = ["packLeader", "rootbound"];
        const { spell, summoned } = make();
        spell.castSpell();
        const [definition] = summoned()[0]!;
        const boosted = applySummonAugments(definition, () => active);
        expect(boosted.stats.attack_power).toBeCloseTo(40 * 0.6 * 1.2);
        expect(boosted.stats.health_max).toBeCloseTo(400 * 0.6 * 1.2);
    });

    it("reads the augment live: swapping it out applies on the next cast", () => {
        active = ["packLeader"];
        const { spell, summoned, minions } = make();
        spell.castSpell();
        minions.forEach((minion) => {
            minion.alive = false;
            minion.emit("minion:dead");
        });
        active = [];
        spell.effect();
        expect(summoned()).toHaveLength(3);
        expect(summoned()[2]![0].stats.attack_power).toBe(40);
        expect(spell.pets).toHaveLength(1);
    });

    it("Command redirects and buffs every beast (with Primal Bond too)", () => {
        active = ["packLeader", "primalBond"];
        const { spell, minions, scene } = make();
        spell.castSpell();
        const enemy = target();
        spell.castSpell(enemy);
        expect(minions).toHaveLength(2);
        for (const minion of minions) {
            expect(minion.focus).toHaveBeenCalledWith(enemy);
            expect(minion.stats.attack_power).toBeCloseTo(24 * 1.15);
        }
        expect(scene.time.delayedCall).toHaveBeenCalledTimes(2);
        expect(spell.player.resource.adjustValue).toHaveBeenCalledTimes(2);
        spell.onTargetCleared();
        for (const minion of minions) expect(minion.focus).toHaveBeenLastCalledWith(null);
    });

    it("keeps Command while one beast lives; the last death starts the summon cooldown", () => {
        active = ["packLeader"];
        const { spell, minions, counters, scene } = make();
        spell.castSpell();
        spell.castSpell(target());
        const [first, second] = minions as [FakeMinion, FakeMinion];
        first.alive = false;
        first.emit("minion:dead");
        expect(spell.slotState).toBe("alternate");
        expect(spell.pets.map((pet) => pet.minion)).toEqual([second]);
        spell.cooldownTimer = undefined;
        spell.castSpell(target());
        expect(second.focus).toHaveBeenCalledTimes(2);
        expect(first.focus).toHaveBeenCalledOnce();
        second.alive = false;
        second.emit("minion:dead");
        second.emit("destroy");
        expect(spell.slotState).toBe("primary");
        expect(spell.pets).toEqual([]);
        expect(scene.tweens.addCounter).toHaveBeenLastCalledWith(
            expect.objectContaining({ duration: 30000 })
        );
        expect(spell.cooldownTimer).toBe(counters.at(-1));
    });

    it("a recast releases any old pack before raising the new one", () => {
        active = ["packLeader"];
        const { spell, minions } = make();
        spell.effect();
        const old = [...minions];
        spell.effect();
        for (const minion of old) {
            expect(minion.dismiss).toHaveBeenCalledOnce();
            expect(minion.listenerCount("minion:dead")).toBe(0);
        }
        expect(spell.pets.map((pet) => pet.minion)).toEqual(minions.slice(2));
        expect(spell.slotState).toBe("alternate");
    });

    it("cleanup releases and dismisses both beasts, idempotently, as does scene shutdown", () => {
        active = ["packLeader"];
        const { spell, minions, scene } = make();
        spell.castSpell();
        spell.castSpell(target());
        const timers = scene.time.delayedCall.mock.results.map((result) => result.value);
        spell.cleanup();
        spell.cleanup();
        scene.events.emit(Scenes.Events.SHUTDOWN);
        for (const minion of minions) {
            expect(minion.dismiss).toHaveBeenCalledOnce();
            expect(minion.listenerCount("minion:dead")).toBe(0);
            expect(minion.listenerCount("destroy")).toBe(0);
            expect(minion.stats.attack_power).toBeCloseTo(24);
        }
        for (const timer of timers) expect(timer.remove).toHaveBeenCalledOnce();
        expect(scene.events.listenerCount(Scenes.Events.SHUTDOWN)).toBe(0);
        expect(spell.pets).toEqual([]);
        expect(spell.slotState).toBe("primary");
    });

    it("each beast releases itself on scene shutdown", () => {
        active = ["packLeader"];
        const { spell, minions, scene } = make();
        spell.castSpell();
        scene.events.emit(Scenes.Events.SHUTDOWN);
        for (const minion of minions) expect(minion.listenerCount("minion:dead")).toBe(0);
        expect(scene.events.listenerCount(Scenes.Events.SHUTDOWN)).toBe(0);
    });
});

describe("Pack Leader gating", () => {
    const slots = <T>(...ids: (T | null)[]): (T | null)[] => [
        ...ids,
        ...Array<null>(5 - ids.length).fill(null),
    ];
    const ranger = (abilities: SpellType[]) =>
        resolvePassives({
            character: "Ranger" as PlayerName,
            ascension: null,
            abilityLoadout: slots(...abilities),
            passiveLoadout: slots("PackLeader"),
            learnedPassives: ["PackLeader"],
        });

    it("is active with Summon Beast equipped, inactive (no augment, no HP) without it", () => {
        expect(ranger(["SummonBeast"]).augments).toEqual(["packLeader"]);
        expect(ranger(["SummonBeast"]).stats).toEqual({ health_max: 6 });
        const off = ranger(["SnareTrap"]);
        expect(off.inactive).toEqual(["PackLeader"]);
        expect(off.augments).toEqual([]);
        expect(off.stats).toEqual({});
    });
});

describe("Pack Leader on the card", () => {
    const stats = { attack_power: 100, health_max: 200 } as never;
    const card = (augments: AugmentId[]) =>
        spellPreview("SummonBeast", 1, stats, stats, "mana", undefined, {}, augments);
    const row = (augments: AugmentId[], label: string) =>
        card(augments).rows.find((r) => r.label === label)?.value;

    it("shows 2 beasts at 60% attack power and max health each, as combat summons", () => {
        const pack = summonBeastPack(AUGMENT_PARAMS.packLeader);
        expect(row(["packLeader"], "Beasts")).toBe(2);
        expect(row(["packLeader"], "Pet attack power")).toBeCloseTo(40 * pack.statsMultiplier);
        expect(row(["packLeader"], "Pet max health")).toBeCloseTo(120);
        expect(row(["packLeader"], "Command attack power")).toBe(row([], "Command attack power"));
        expect(card(["packLeader"]).notes.join(" ")).toMatch(/2 beasts at 60% stats/);
    });

    it("is unchanged without the augment (Primal Bond alone keeps the lone-beast rows)", () => {
        expect(row([], "Beasts")).toBeUndefined();
        expect(row(["primalBond"], "Beasts")).toBeUndefined();
        const lone = card([]).rows;
        expect(card(["primalBond"]).rows.slice(0, lone.length)).toEqual(lone);
    });
});
