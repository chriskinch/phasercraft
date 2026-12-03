import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Events, Scenes } from "phaser";
import RaiseUndead, { UNDEAD_SPAWN_SPACING, UNDEAD_TINT } from "./RaiseUndead";
import Corpses from "@entities/Enemy/Corpses";
import type { DeathContext } from "@entities/Enemy/death";
import type Minion from "@entities/Minion/Minion";
import type { MinionEnd } from "@entities/Minion/Minion";
import type { MinionSummon } from "@entities/Minion/Allies";
import { applySummonAugments } from "@entities/Minion/minionAugments";
import { AUGMENT_PARAMS } from "@/lib/augments";
import { resolvePassives } from "@/lib/passives";
import { SPELL_VALUES, raiseUndeadArmy, spellPreview } from "@/lib/spellValues";
import { spellDefDefaults } from "@/types/game";
import type { SpellType } from "@/types/game";
import type { PlayerName } from "@entities/Player/AssignClass";
import type { AugmentId } from "@/types/augments";
import type { Scene } from "phaser";

// Legion (#963, docs/specs/passives.md → Legendary): each corpse raises 2
// minions, the Raise Undead cap is 8 (from 5), and each minion lasts 30% less.
// Phaser is mocked at the entity seam: a real corpse registry, the scene's
// allied group a stub handing out fake minions, and the active augments the
// test's, read through the real Spell hook.

let active: AugmentId[] = [];
vi.mock("@helpers/playerAugments", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@helpers/playerAugments")>()),
    playerAugments: () => active,
}));

type FakeMinion = Minion & Events.EventEmitter;

const context = (over: Partial<DeathContext> = {}): DeathContext =>
    ({
        id: "dead",
        x: 120,
        y: 80,
        key: "baby-ghoul",
        bestiaryId: "baby-ghoul",
        combat_type: "melee",
        level: 1,
        stats: {
            damage: 40,
            speed: 150,
            range: 30,
            attack_speed: 1.5,
            health_max: 200,
            health_regen_rate: 2,
            health_regen_value: 10,
        },
        sprite_scale: 2,
        scale: 1,
        boss: false,
        minion: false,
        banes: [],
        dots: [],
        marks: [],
        killer: "player",
        killedBy: [],
        ...over,
    }) as DeathContext;

const registries: Corpses[] = [];
afterEach(() => {
    registries.splice(0).forEach((registry) => registry.cleanup());
});

beforeEach(() => {
    active = [];
});

function make() {
    const events = new Events.EventEmitter();
    const scene = {
        events,
        time: { delayedCall: vi.fn(() => ({ remove: vi.fn() })) },
        tweens: { addCounter: vi.fn(() => ({ getValue: () => 0, stop: vi.fn() })) },
        allies: { summon: vi.fn() },
    };
    const minions: FakeMinion[] = [];
    scene.allies.summon.mockImplementation(() => {
        const minion = new Events.EventEmitter();
        Object.assign(minion, { alive: true, monster: { setTint: vi.fn() } });
        minions.push(minion as FakeMinion);
        return minion;
    });
    const registry = Corpses.for(scene as unknown as Scene);
    registries.push(registry);
    const health = { getValue: () => 50, stats: { max: 100 }, adjustValue: vi.fn() };
    const resource = { name: "mana", adjustValue: vi.fn(), off: vi.fn(), getValue: () => 100 };
    const spell = Object.create(RaiseUndead.prototype) as RaiseUndead;
    Object.assign(spell, {
        ...spellDefDefaults("RaiseUndead"),
        spellType: "RaiseUndead",
        scene,
        player: { x: 0, y: 0, alive: true, stats: { speed: 100 }, resource, health },
        slotState: "primary",
        level: 1,
        typedCost: 50,
        hasAnimation: false,
        enabled: true,
        button: {
            setEnabled: vi.fn(),
            setEvents: vi.fn(),
            out: vi.fn(),
            hideCooldown: vi.fn(),
            showCooldown: vi.fn(),
            setCooldownText: vi.fn(),
            cleanup: vi.fn(),
            primedTint: vi.fn(),
            clearPrimed: vi.fn(),
        },
    });
    spell.applyLevel();
    const corpse = (ctx = context()) => registry.add(ctx, vi.fn());
    const summoned = () =>
        scene.allies.summon.mock.calls.map(
            (call) => call as [MinionSummon, { x: number; y: number }]
        );
    return { spell, scene, registry, minions, corpse, summoned, health, resource };
}

const expire = (minion: FakeMinion, end: MinionEnd = "expired") => {
    minion.alive = false;
    minion.emit("minion:dead", minion, end);
};

describe("Legion", () => {
    it("raises one minion per corpse, cap 5, 30 s, when inactive", () => {
        const { spell, summoned, corpse } = make();
        spell.castSpell(corpse() as never);
        expect(summoned()).toHaveLength(1);
        const [[definition, at]] = summoned() as [[MinionSummon, { x: number; y: number }]];
        expect(definition).toMatchObject({ cap: 5, duration: 30 });
        expect(at).toEqual({ x: 120, y: 80 });
    });

    it("raises 2 minions from one corpse, side by side, for one cost", () => {
        active = ["legion"];
        const { spell, summoned, minions, corpse, resource, registry } = make();
        const target = corpse();
        spell.castSpell(target as never);
        const calls = summoned();
        expect(calls).toHaveLength(AUGMENT_PARAMS.legion.minionsPerCorpse);
        expect(calls.map(([, at]) => at)).toEqual([
            { x: 120 - UNDEAD_SPAWN_SPACING / 2, y: 80 },
            { x: 120 + UNDEAD_SPAWN_SPACING / 2, y: 80 },
        ]);
        // Each at the full stat share: Legion's cost is the shorter lifespan.
        for (const [definition] of calls)
            expect(definition.stats).toMatchObject({ attack_power: 20, health_max: 100 });
        for (const minion of minions)
            expect(minion.monster.setTint).toHaveBeenCalledWith(UNDEAD_TINT);
        expect(resource.adjustValue).toHaveBeenCalledOnce();
        expect(registry.has(target)).toBe(false);
    });

    it("raises the cap to 8 and cuts each minion's lifespan by 30% (×0.7)", () => {
        active = ["legion"];
        const { spell, summoned, corpse } = make();
        spell.castSpell(corpse() as never);
        for (const [definition] of summoned()) {
            expect(definition.cap).toBe(8);
            expect(definition.duration).toBe(SPELL_VALUES.RaiseUndead.duration * 0.7);
            expect(definition.duration).toBe(21);
        }
    });

    it("never raises the same corpse twice", () => {
        active = ["legion"];
        const { spell, summoned, corpse } = make();
        const target = corpse();
        spell.castSpell(target as never);
        spell.effect(target);
        expect(summoned()).toHaveLength(2);
    });

    it("a healer corpse heals once, however many minions it raises", () => {
        active = ["legion"];
        const { spell, summoned, corpse, health } = make();
        spell.castSpell(corpse(context({ combat_type: "healer" })) as never);
        expect(summoned()).toHaveLength(2);
        expect(health.adjustValue).toHaveBeenCalledOnce();
    });

    it("stacks with Grave Pact: +25% on top of the shorter lifespan", () => {
        active = ["legion", "gravePact"];
        const { spell, summoned, corpse } = make();
        spell.castSpell(corpse() as never);
        const boosted = applySummonAugments(summoned()[0]![0], () => active);
        expect(boosted.duration).toBeCloseTo(21 * 1.25);
    });

    it("stacks with Grave Burst: still 2 minions, cap 8, 21 s", () => {
        active = ["legion", "graveBurst"];
        const { spell, summoned, corpse } = make();
        spell.castSpell(corpse() as never);
        expect(summoned()).toHaveLength(2);
        for (const [definition] of summoned())
            expect(definition).toMatchObject({ cap: 8, duration: 21 });
    });

    it("reads the augment live: swapping it out applies on the next cast", () => {
        active = ["legion"];
        const { spell, summoned, corpse } = make();
        spell.castSpell(corpse() as never);
        active = [];
        spell.effect(corpse());
        expect(summoned()).toHaveLength(3);
        expect(summoned()[2]![0]).toMatchObject({ cap: 5, duration: 30 });
    });
});

describe("the per-minion expiry seam", () => {
    it("runs onMinionExpired for each raised minion that expires, once", () => {
        active = ["legion"];
        const { spell, minions, corpse } = make();
        const expired = vi.spyOn(
            spell as never as { onMinionExpired: () => void },
            "onMinionExpired"
        );
        spell.castSpell(corpse() as never);
        const [first, second] = minions as [FakeMinion, FakeMinion];
        expire(first);
        expire(first);
        expect(expired).toHaveBeenCalledExactlyOnceWith(first);
        expect(first.listenerCount("minion:dead")).toBe(0);
        expect(second.listenerCount("minion:dead")).toBe(1);
    });

    it("ignores minions killed or replaced", () => {
        const { spell, minions, corpse } = make();
        const expired = vi.spyOn(
            spell as never as { onMinionExpired: () => void },
            "onMinionExpired"
        );
        spell.castSpell(corpse() as never);
        spell.effect(corpse());
        const [killed, replaced] = minions as [FakeMinion, FakeMinion];
        expire(killed, "killed");
        expire(replaced, "replaced");
        expect(expired).not.toHaveBeenCalled();
        expect(killed.listenerCount("minion:dead")).toBe(0);
        expect(replaced.listenerCount("minion:dead")).toBe(0);
    });

    it("cleanup releases every live minion's listener, idempotently, and so does shutdown", () => {
        active = ["legion"];
        const { spell, minions, corpse, scene } = make();
        const expired = vi.spyOn(
            spell as never as { onMinionExpired: () => void },
            "onMinionExpired"
        );
        spell.castSpell(corpse() as never);
        spell.cleanup();
        spell.cleanup();
        for (const minion of minions) {
            expect(minion.listenerCount("minion:dead")).toBe(0);
            expire(minion);
        }
        expect(expired).not.toHaveBeenCalled();
        scene.events.emit(Scenes.Events.SHUTDOWN);
        expect(scene.events.listenerCount(Scenes.Events.UPDATE)).toBe(0);
    });
});

describe("Legion gating", () => {
    const slots = <T>(...ids: (T | null)[]): (T | null)[] => [
        ...ids,
        ...Array<null>(5 - ids.length).fill(null),
    ];
    const occultist = (abilities: SpellType[]) =>
        resolvePassives({
            character: "Occultist" as PlayerName,
            ascension: null,
            abilityLoadout: slots(...abilities),
            passiveLoadout: slots("Legion"),
            learnedPassives: ["Legion"],
        });

    it("is active with Raise Undead equipped, inactive (no augment, no MP) without it", () => {
        expect(occultist(["RaiseUndead"]).augments).toEqual(["legion"]);
        expect(occultist(["RaiseUndead"]).stats).toEqual({ magic_power: 6 });
        const off = occultist(["SiphonSoul"]);
        expect(off.inactive).toEqual(["Legion"]);
        expect(off.augments).toEqual([]);
        expect(off.stats).toEqual({});
    });

    it("an inactive Legion leaves the cast unchanged", () => {
        active = occultist(["SiphonSoul"]).augments;
        const { spell, summoned, corpse } = make();
        spell.castSpell(corpse() as never);
        expect(summoned()).toHaveLength(1);
        expect(summoned()[0]![0]).toMatchObject({ cap: 5, duration: 30 });
    });
});

describe("Legion on the card", () => {
    const stats = {} as never;
    const card = (augments: AugmentId[]) =>
        spellPreview("RaiseUndead", 1, stats, stats, "mana", undefined, {}, augments);
    const row = (augments: AugmentId[], label: string) =>
        card(augments).rows.find((r) => r.label === label)?.value;

    it("shows 2 minions per corpse, cap 8 and a 21 s lifespan, as combat raises", () => {
        const army = raiseUndeadArmy(AUGMENT_PARAMS.legion);
        expect(row(["legion"], "Minions")).toBe(army.perCorpse);
        expect(row(["legion"], "Duration")).toBe(army.duration);
        expect(row(["legion"], "Minion stats")).toBe(row([], "Minion stats"));
        expect(card(["legion"]).notes.join(" ")).toMatch(/as 2 minions\. Up to 8 at once/);
    });

    it("is unchanged without the augment (Grave Burst alone)", () => {
        expect(row([], "Minions")).toBeUndefined();
        expect(row([], "Duration")).toBe(30);
        expect(card([]).notes.join(" ")).toMatch(/Up to 5 at once/);
        // Grave Burst adds its own rows (RaiseUndead.graveBurst.test.ts), not Legion's.
        expect(row(["graveBurst"], "Minions")).toBeUndefined();
        expect(row(["graveBurst"], "Duration")).toBe(30);
    });
});
