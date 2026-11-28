import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import store from "@store";
import { equipPassive, loadGame } from "@store/gameReducer";
import type { GameState } from "@store/gameReducer";
import { ABILITY_SLOTS } from "@/types/game";
import type { PassiveType, SpellLevel, SpellType } from "@/types/game";
import type { PlayerName } from "@entities/Player/AssignClass";
import { SPELL_VALUES } from "@/lib/spellValues";
import { playerSchoolBonuses, watchSchoolBonuses } from "@helpers/playerAugments";
import { NO_SCHOOL_BONUSES } from "@/lib/augments";
import Spell from "./Spell";
import Enrage from "./Enrage";
import PowerInfusion from "./PowerInfusion";
import Retaliation from "./Retaliation";
import SanguinePact from "./SanguinePact";
import Focus from "./Focus";

vi.mock("@entities/Weapons/Projectile", () => ({ default: vi.fn() }));
vi.mock("@services/sfx", () => ({ playSfx: vi.fn(() => true) }));

// Inner Blaze (#910, docs/specs/passives.md → Augment hook pattern): the boon
// seam. A boon from a spell of exactly the fire school lasts 25% longer,
// added to the effect-duration bonus (one S2 extension: a ticking boon keeps
// whole ticks). Real store and resolver; spells are the real prototypes with
// constructor-free fakes (no Phaser boot), as in Spell.effectBonuses.test.ts.

const slots = (...ids: PassiveType[]): (PassiveType | null)[] => [
    ...ids,
    ...Array<null>(ABILITY_SLOTS - ids.length).fill(null),
];

function setup(
    passives: PassiveType[] = [],
    character: PlayerName = "Mage",
    overrides: Partial<GameState> = {}
) {
    store.dispatch(
        loadGame({
            level: { currentLevel: 50, xpRemaining: 0, toNextLevel: 0 }, // all passive slots open
            character,
            currentArea: "town",
            learnedPassives: passives,
            passiveLoadout: slots(...passives),
            ...overrides,
        })
    );
}

const releases: (() => void)[] = [];
beforeEach(() => setup());
afterEach(() => {
    for (const release of releases.splice(0)) release();
});

// The real prototype with what applyLevel reads (its L1 base fields).
function make<T extends Spell>(
    Class: abstract new (...args: never[]) => T,
    spellType: SpellType,
    fields: Record<string, unknown> = {},
    level: SpellLevel = 1
) {
    const spell = Object.create(Class.prototype) as T & Record<string, unknown>;
    Object.assign(spell, { spellType, level, ...fields });
    spell.applyLevel();
    return spell;
}

const enrage = (level?: SpellLevel) =>
    make(
        Enrage,
        "Enrage",
        {
            baseDuration: SPELL_VALUES.Enrage.duration,
            baseValue: SPELL_VALUES.Enrage.modifiers,
        },
        level
    );
const powerInfusion = () =>
    make(PowerInfusion, "PowerInfusion", {
        baseDuration: SPELL_VALUES.PowerInfusion.duration,
        baseValue: SPELL_VALUES.PowerInfusion.modifiers,
    });
const retaliation = (level?: SpellLevel) =>
    make(Retaliation, "Retaliation", { baseDuration: SPELL_VALUES.Retaliation.duration }, level);
const sanguinePact = () =>
    make(SanguinePact, "SanguinePact", {
        baseDuration: SPELL_VALUES.SanguinePact.duration,
        baseValue: {},
    });
const focus = () => make(Focus, "Focus", { baseDuration: SPELL_VALUES.Focus.duration });

describe("fire boon duration (Inner Blaze)", () => {
    it("extends a non-ticking fire boon by exactly 25%", () => {
        expect([enrage().duration, retaliation().duration]).toEqual([5, 5]);
        setup(["InnerBlaze"]);
        expect(enrage().duration).toBeCloseTo(6.25);
        expect(retaliation().duration).toBeCloseTo(6.25);
        // On top of the level curve: Retaliation L3 is 7.5 s → 9.375 s.
        expect(retaliation(3).duration).toBeCloseTo(9.375);
    });

    it("rounds a ticking fire boon up to whole ticks: Power Infusion 15 s / 1 s → 19 s", () => {
        expect(powerInfusion().duration).toBe(15);
        setup(["InnerBlaze"]);
        // 15 × 1.25 = 18.75 s → 19 whole 1 s ticks.
        const spell = powerInfusion();
        expect(spell.duration).toBe(19);
        expect(spell.duration / SPELL_VALUES.PowerInfusion.durationTick).toBe(19);
    });

    it("restores resource for every one of the extra whole ticks", () => {
        setup(["InnerBlaze"]);
        const spell = powerInfusion();
        const addEvent = vi.fn((config: { delay: number; repeat?: number }) => ({
            ...config,
            remove: vi.fn(),
        }));
        Object.assign(spell, {
            scene: { time: { addEvent } },
            player: {
                boons: { addEffect: vi.fn() },
                hero: { setTint: vi.fn() },
                resource: { name: "mana", adjustValue: vi.fn() },
            },
        });
        spell.effect();
        const [restore, expiry] = addEvent.mock.calls.map(([config]) => config);
        // 19 ticks of 1 s: the first plus 18 repeats.
        expect(restore).toMatchObject({ delay: 1000, repeat: 18 });
        expect(expiry).toMatchObject({ delay: 19 * 1000 + 1 });
    });

    it("adds to the effect-duration bonus (Patience +15%): one extension", () => {
        setup(["InnerBlaze", "Patience"]);
        // 5 × (1 + 0.25 + 0.15) = 7 s.
        expect(enrage().duration).toBeCloseTo(7);
        // 15 × 1.40 = 21 s, already whole ticks.
        expect(powerInfusion().duration).toBe(21);
    });

    it("leaves combo-school and other-school boons alone", () => {
        const plain = [sanguinePact().duration, focus().duration];
        setup(["InnerBlaze"]);
        // Sanguine Pact is blood (fire + dark), Focus arcane.
        expect([sanguinePact().duration, focus().duration]).toEqual(plain);
    });

    it("does nothing without Inner Blaze, or when it is inactive (school lost)", () => {
        setup(["Kindling"]);
        expect(enrage().duration).toBe(5);
        // An Occultist has no fire school: the equipped epic is inactive.
        setup(["InnerBlaze"], "Occultist" as PlayerName);
        expect([enrage().duration, powerInfusion().duration]).toEqual([5, 15]);
    });

    it("re-derives a fire boon's duration live when Inner Blaze is equipped or removed", () => {
        setup([], "Mage", { learnedPassives: ["InnerBlaze"] });
        const spell = enrage();
        (spell as unknown as { watchEffectDurations(): void }).watchEffectDurations();
        const setLevel = vi.spyOn(spell, "setLevel");
        store.dispatch(equipPassive(0, "InnerBlaze"));
        expect(setLevel).toHaveBeenCalledWith(1);
        expect(spell.duration).toBeCloseTo(6.25);
        store.dispatch(equipPassive(0, null));
        expect(spell.duration).toBe(5);
        // Released in cleanup(): later swaps no longer reach it.
        Object.assign(spell, {
            scene: { events: { off: vi.fn() } },
            player: { resource: { off: vi.fn() } },
            button: { cleanup: vi.fn() },
        });
        spell.cleanup();
        setLevel.mockClear();
        store.dispatch(equipPassive(0, "InnerBlaze"));
        expect(setLevel).not.toHaveBeenCalled();
    });
});

describe("watchSchoolBonuses", () => {
    it("reports only changes of that school's bonuses", () => {
        setup([], "Mage", { learnedPassives: ["InnerBlaze", "Insight", "DeepChill"] });
        const fire = vi.fn();
        const frost = vi.fn();
        releases.push(watchSchoolBonuses("fire", fire), watchSchoolBonuses("frost", frost));
        store.dispatch(equipPassive(0, "Insight"));
        expect(fire).not.toHaveBeenCalled();
        store.dispatch(equipPassive(1, "InnerBlaze"));
        expect(fire).toHaveBeenCalledOnce();
        expect(playerSchoolBonuses("fire")).toEqual({
            ...NO_SCHOOL_BONUSES,
            damagePct: 10,
            boonDurationPct: 25,
        });
        expect(frost).not.toHaveBeenCalled();
        expect(playerSchoolBonuses("frost")).toEqual(NO_SCHOOL_BONUSES);
    });
});
