// @vitest-environment node
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import BloodFurnace from "./BloodFurnace";
import store from "@store";
import { loadGame } from "@store/gameReducer";
import type { PassiveType, SpellOptions, SpellType } from "@/types/game";
import { playerSourceDamageMultiplier, setBloodFurnaceActive } from "@helpers/playerAugments";
import { WEAPON_SOURCE, spellSource } from "@entities/Enemy/events";
import type { PlayerName } from "@entities/Player/AssignClass";

// Spell base (a Phaser Sprite) replaced with a plain class at the entity seam.
vi.mock("./Spell", () => ({
    default: class {
        constructor(config: Record<string, unknown>) {
            Object.assign(this, config);
        }
        cleanup(): void {}
    },
}));

type Timer = {
    delay: number;
    repeat?: number;
    callback: () => void;
    callbackScope: unknown;
    remove: ReturnType<typeof vi.fn>;
};

const setup = (hp = 1000) => {
    const timers: Timer[] = [];
    const scene = {
        time: {
            addEvent: vi.fn((cfg: Omit<Timer, "remove">) => {
                const t = { ...cfg, remove: vi.fn() };
                timers.push(t);
                return t;
            }),
        },
        events: { once: vi.fn(), off: vi.fn() },
    };
    const health = {
        value: hp,
        getValue: () => health.value,
        adjustValue: vi.fn((a: number) => (health.value += a)),
    };
    const resource = {
        name: "mana",
        value: 0,
        adjustValue: vi.fn((a: number) => (resource.value += a)),
    };
    const player = { alive: true, health, resource };
    const spell = new BloodFurnace({} as SpellOptions);
    Object.assign(spell, { scene, player });
    const fire = (t: Timer) => t.callback.call(t.callbackScope);
    return { spell, scene, timers, health, resource, player, fire };
};

describe("BloodFurnace", () => {
    it("declares self target, zero cost, duration and cooldown", () => {
        const { spell } = setup();
        expect(spell.targetKind).toBe("self");
        expect(spell.cost.mana).toBe(0);
        expect(spell.duration).toBe(5);
        expect(spell.cooldown).toBe(15);
    });

    it("each tick drains health and restores mana", () => {
        const { spell, timers, health, resource, fire } = setup();
        spell.effect();
        const [tick] = timers;
        expect(tick!.delay).toBe(500);
        expect(tick!.repeat).toBe(9);
        fire(tick!);
        fire(tick!);
        expect(health.value).toBe(964);
        expect(resource.value).toBe(36);
        expect(health.adjustValue).toHaveBeenCalledWith(-18, "physical", false);
    });

    it("stops at duration end and releases timers", () => {
        const { spell, timers, scene, fire } = setup();
        spell.effect();
        fire(timers[1]!);
        expect(timers[0]!.remove).toHaveBeenCalled();
        expect(timers[1]!.remove).toHaveBeenCalled();
        expect(scene.events.off).toHaveBeenCalledWith("player:dead", spell.endFurnace, spell);
        expect(spell.tickTimer).toBeUndefined();
    });

    it("never kills the player: stops instead of a lethal tick", () => {
        const { spell, timers, health, resource, fire } = setup(18);
        spell.effect();
        fire(timers[0]!);
        expect(health.adjustValue).not.toHaveBeenCalled();
        expect(resource.value).toBe(0);
        expect(timers[0]!.remove).toHaveBeenCalled();
    });

    it("stops on player death", () => {
        const { spell, timers, scene, player, health, fire } = setup();
        spell.effect();
        expect(scene.events.once).toHaveBeenCalledWith("player:dead", spell.endFurnace, spell);
        player.alive = false;
        fire(timers[0]!);
        expect(health.adjustValue).not.toHaveBeenCalled();
        expect(timers[0]!.remove).toHaveBeenCalled();
    });

    it("cleanup is idempotent and releases both timers once", () => {
        const { spell, timers } = setup();
        spell.effect();
        spell.cleanup();
        spell.cleanup();
        expect(timers[0]!.remove).toHaveBeenCalledTimes(1);
        expect(timers[1]!.remove).toHaveBeenCalledTimes(1);
    });
});

// Hunger (#917): the drain is a dark health cost, −25%; the mana restored is
// unchanged. Real store and resolver; read on (re)derive (applyLevel).
describe("BloodFurnace with Hunger", () => {
    const equip = (character: PlayerName, ...passives: PassiveType[]) =>
        store.dispatch(
            loadGame({
                level: { currentLevel: 50, xpRemaining: 0, toNextLevel: 0 }, // all slots open
                character,
                currentArea: "forest",
                learnedSpells: {},
                abilityLoadout: [null, null, null, null, null],
                learnedPassives: passives,
                passiveLoadout: [...passives, ...Array<null>(5 - passives.length).fill(null)],
            })
        );
    afterEach(() => equip("Occultist"));

    it("drains 25% less health per tick and restores the same mana", () => {
        equip("Occultist", "Hunger");
        const { spell, timers, health, resource, fire } = setup();
        expect(spell.hpPerTick).toBe(13.5);
        spell.effect();
        fire(timers[0]!);
        fire(timers[0]!);
        expect(health.adjustValue).toHaveBeenCalledWith(-13.5, "physical", false);
        expect(health.value).toBe(973);
        expect(resource.value).toBe(36);
    });

    it("judges the never-kill check on the reduced drain", () => {
        equip("Occultist", "Hunger");
        const { spell, timers, health, fire } = setup(18);
        spell.effect();
        fire(timers[0]!);
        expect(health.adjustValue).toHaveBeenCalledWith(-13.5, "physical", false);
    });

    it("is off without the dark school, and re-derives when Hunger changes", () => {
        equip("Mage", "Hunger");
        const { spell } = setup();
        expect(spell.hpPerTick).toBe(18);
        equip("Occultist", "Hunger");
        spell.applyLevel();
        expect(spell.hpPerTick).toBe(13.5);
        equip("Occultist");
        spell.applyLevel();
        expect(spell.hpPerTick).toBe(18);
    });
});

// Crimson Engine (#959): player spell hits ×1.2 while the furnace burns. Real
// store and resolver; read live at each hit.
describe("BloodFurnace with Crimson Engine", () => {
    const equip = (abilities: SpellType[], passives: PassiveType[]) =>
        store.dispatch(
            loadGame({
                level: { currentLevel: 50, xpRemaining: 0, toNextLevel: 0 },
                character: "Occultist",
                currentArea: "forest",
                learnedSpells: Object.fromEntries(abilities.map((a) => [a, 1])),
                abilityLoadout: [...abilities, ...Array<null>(5 - abilities.length).fill(null)],
                learnedPassives: passives,
                passiveLoadout: [...passives, ...Array<null>(5 - passives.length).fill(null)],
            })
        );
    beforeEach(() => setBloodFurnaceActive(false));
    afterEach(() => {
        equip([], []);
        setBloodFurnaceActive(false);
    });
    const spellHit = spellSource("Fireball");

    it("scales spell hits x1.2 only while the furnace burns", () => {
        equip(["BloodFurnace"], ["CrimsonEngine"]);
        const { spell, timers } = setup();
        expect(playerSourceDamageMultiplier(spellHit)).toBe(1);
        spell.effect();
        expect(playerSourceDamageMultiplier(spellHit)).toBeCloseTo(1.2);
        // Not weapon, DoT, minion or thorns hits.
        expect(playerSourceDamageMultiplier(WEAPON_SOURCE)).toBe(1);
        expect(playerSourceDamageMultiplier({ kind: "dot", id: "burn" })).toBe(1);
        expect(playerSourceDamageMultiplier({ kind: "minion" })).toBe(1);
        // Ends with the duration timer.
        timers[1]!.callback.call(timers[1]!.callbackScope);
        expect(playerSourceDamageMultiplier(spellHit)).toBe(1);
    });

    it("does nothing when Blood Furnace is not equipped", () => {
        equip([], ["CrimsonEngine"]);
        const { spell } = setup();
        spell.effect();
        expect(playerSourceDamageMultiplier(spellHit)).toBe(1);
    });

    it("applies live: swapping the passive mid-burn changes the next hit", () => {
        equip(["BloodFurnace"], []);
        const { spell } = setup();
        spell.effect();
        expect(playerSourceDamageMultiplier(spellHit)).toBe(1);
        equip(["BloodFurnace"], ["CrimsonEngine"]);
        expect(playerSourceDamageMultiplier(spellHit)).toBeCloseTo(1.2);
    });

    it("stops on cleanup and stacks with Reclaim without double-counting", () => {
        equip(["BloodFurnace"], ["CrimsonEngine", "Reclaim"]);
        const { spell } = setup();
        spell.effect();
        expect(playerSourceDamageMultiplier(spellHit)).toBeCloseTo(1.2);
        spell.cleanup();
        expect(playerSourceDamageMultiplier(spellHit)).toBe(1);
    });
});

// Reclaim (#960): 50% of the health spent heals back over 5 s after the burn.
describe("BloodFurnace with Reclaim", () => {
    const equip = (abilities: SpellType[], passives: PassiveType[]) =>
        store.dispatch(
            loadGame({
                level: { currentLevel: 50, xpRemaining: 0, toNextLevel: 0 },
                character: "Occultist",
                currentArea: "forest",
                learnedSpells: Object.fromEntries(abilities.map((a) => [a, 1])),
                abilityLoadout: [...abilities, ...Array<null>(5 - abilities.length).fill(null)],
                learnedPassives: passives,
                passiveLoadout: [...passives, ...Array<null>(5 - passives.length).fill(null)],
            })
        );
    beforeEach(() => setBloodFurnaceActive(false));
    afterEach(() => {
        equip([], []);
        setBloodFurnaceActive(false);
    });
    // Run a full burn (10 ticks of 18 = 180 spent), then end it by duration.
    const burnOut = (ctx: ReturnType<typeof setup>) => {
        ctx.spell.effect();
        for (let i = 0; i < 10; i++) ctx.fire(ctx.timers[0]!);
        ctx.fire(ctx.timers[1]!);
        return ctx.timers.slice(2);
    };
    const healed = (ctx: ReturnType<typeof setup>) =>
        ctx.health.adjustValue.mock.calls
            .map((c) => c[0] as number)
            .filter((a) => a > 0)
            .reduce((a, b) => a + b, 0);

    it("heals back 50% of the health spent over 5 s once the burn ends", () => {
        equip(["BloodFurnace"], ["Reclaim"]);
        const ctx = setup();
        const [heal] = burnOut(ctx);
        expect(heal!.delay).toBe(500);
        expect(heal!.repeat).toBe(9);
        expect(healed(ctx)).toBe(0);
        for (let i = 0; i < 10; i++) ctx.fire(heal!);
        expect(healed(ctx)).toBeCloseTo(90);
        ctx.fire(heal!); // Past the last tick: nothing more.
        expect(healed(ctx)).toBeCloseTo(90);
    });

    it("tracks only health actually spent (early end on low health)", () => {
        equip(["BloodFurnace"], ["Reclaim"]);
        const ctx = setup(40);
        ctx.spell.effect();
        ctx.fire(ctx.timers[0]!); // 40 -> 22
        ctx.fire(ctx.timers[0]!); // 22 -> 4
        ctx.fire(ctx.timers[0]!); // would kill: ends early
        const heal = ctx.timers[2]!;
        for (let i = 0; i < 10; i++) ctx.fire(heal);
        expect(healed(ctx)).toBeCloseTo(18);
    });

    it("does nothing when the passive is not slotted", () => {
        equip(["BloodFurnace"], []);
        const ctx = setup();
        expect(burnOut(ctx)).toHaveLength(0);
        expect(healed(ctx)).toBe(0);
    });

    it("does nothing when Blood Furnace is not equipped", () => {
        equip([], ["Reclaim"]);
        const ctx = setup();
        expect(burnOut(ctx)).toHaveLength(0);
    });

    it("stacks with Crimson Engine", () => {
        equip(["BloodFurnace"], ["CrimsonEngine", "Reclaim"]);
        const ctx = setup();
        const [heal] = burnOut(ctx);
        expect(playerSourceDamageMultiplier(spellSource("Fireball"))).toBe(1);
        for (let i = 0; i < 10; i++) ctx.fire(heal!);
        expect(healed(ctx)).toBeCloseTo(90);
    });

    it("cancels the heal-back when the player dies", () => {
        equip(["BloodFurnace"], ["Reclaim"]);
        const ctx = setup();
        const [heal] = burnOut(ctx);
        ctx.fire(heal!);
        const before = healed(ctx);
        ctx.player.alive = false;
        ctx.fire(heal!);
        expect(healed(ctx)).toBe(before);
        expect(heal!.remove).toHaveBeenCalled();
    });

    it("gives no heal-back when the player dies mid-burn", () => {
        equip(["BloodFurnace"], ["Reclaim"]);
        const ctx = setup();
        ctx.spell.effect();
        ctx.fire(ctx.timers[0]!);
        ctx.player.alive = false;
        ctx.spell.endFurnace();
        expect(ctx.timers).toHaveLength(2);
    });

    it("a recast mid-heal merges the remainder into the new heal", () => {
        equip(["BloodFurnace"], ["Reclaim"]);
        const ctx = setup();
        const [first] = burnOut(ctx);
        for (let i = 0; i < 5; i++) ctx.fire(first!); // 45 healed, 45 left
        const before = ctx.timers.length;
        ctx.spell.effect(); // recast: the old heal keeps ticking until the new burn ends
        ctx.fire(ctx.timers[before]!); // one tick of the new burn
        ctx.fire(ctx.timers[before + 1]!); // duration end: 9 spent -> 18*0.5
        const second = ctx.timers[before + 2]!;
        expect(first!.remove).toHaveBeenCalled();
        for (let i = 0; i < 10; i++) ctx.fire(second);
        expect(healed(ctx)).toBeCloseTo(90 + 9);
    });

    it("releases the timers on cleanup", () => {
        equip(["BloodFurnace"], ["Reclaim"]);
        const ctx = setup();
        const [heal] = burnOut(ctx);
        ctx.spell.cleanup();
        expect(heal!.remove).toHaveBeenCalled();
        ctx.fire(heal!);
        expect(healed(ctx)).toBe(0);
    });
});
