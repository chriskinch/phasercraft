import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import store from "@store";
import { loadGame } from "@store/gameReducer";
import type { GameState } from "@store/gameReducer";
import { ABILITY_SLOTS } from "@/types/game";
import type { PassiveType, SpellLevel, SpellType } from "@/types/game";
import { AUGMENT_PARAMS } from "@/lib/augments";
import { SPELL_VALUES } from "@/lib/spellValues";
import Player from "@entities/Player/Player";
import Spell from "./Spell";
import Frostbolt from "./Frostbolt";

vi.mock("@entities/Weapons/Projectile", () => ({ default: vi.fn() }));
vi.mock("@services/sfx", () => ({ playSfx: vi.fn(() => true) }));

// Brittle (#914): frost spell hits roll crit with +15 points against a slowed
// target, through the shared crit seam (Spell.setValue with its target ->
// Player.isCritical(bonus)). Exact school only; off when the passive is
// inactive. Real store; spells are the real prototypes with constructor-free
// fakes (no Phaser boot), as in Spell.effectBonuses.test.ts.

const BONUS = AUGMENT_PARAMS.brittle.schoolSlowedCritChance;

const slots = <T>(...ids: (T | null)[]): (T | null)[] => [
    ...ids,
    ...Array<null>(ABILITY_SLOTS - ids.length).fill(null),
];

function setup(passives: PassiveType[] = [], overrides: Partial<GameState> = {}) {
    store.dispatch(
        loadGame({
            level: { currentLevel: 50, xpRemaining: 0, toNextLevel: 0 }, // all passive slots open
            character: "Mage", // fire, frost, arcane, earth
            currentArea: "town",
            learnedPassives: passives,
            passiveLoadout: slots(...passives),
            ...overrides,
        })
    );
}

beforeEach(() => setup(["Brittle"]));
afterEach(() => vi.restoreAllMocks());

const slowed = { isSlowed: () => true };
const unslowed = { isSlowed: () => false };

// The real prototype with what setValue reads; `bonus()` is the crit bonus
// (points) the last roll took.
function make<T extends Spell>(Class: abstract new (...args: never[]) => T, spellType: SpellType) {
    const spell = Object.create(Class.prototype) as T;
    const isCritical = vi.fn((_bonus?: number) => false);
    Object.assign(spell, {
        spellType,
        level: 1 as SpellLevel,
        player: { banes: { modify: () => ({ magic_power: 100 }) }, isCritical },
    });
    return { spell, bonus: () => isCritical.mock.lastCall?.[0] };
}

describe("Brittle: the crit seam", () => {
    it("adds +15 crit chance to a frost hit on a slowed target", () => {
        const { spell: frostbolt, bonus } = make(Spell, "Frostbolt");
        frostbolt.setValue(SPELL_VALUES.Frostbolt.damage, slowed);
        expect(bonus()).toBe(BONUS);
        expect(BONUS).toBe(15);
    });

    it("adds nothing on an unslowed target, or without a target", () => {
        const { spell: frostbolt, bonus } = make(Spell, "Frostbolt");
        frostbolt.setValue(SPELL_VALUES.Frostbolt.damage, unslowed);
        expect(bonus()).toBe(0);
        frostbolt.setValue(SPELL_VALUES.Frostbolt.damage);
        expect(bonus()).toBe(0);
        // A target that cannot be slowed (e.g. the player for a heal).
        frostbolt.setValue(SPELL_VALUES.Frostbolt.damage, {});
        expect(bonus()).toBe(0);
    });

    it("adds nothing for non-frost or combo-school spells", () => {
        // Fireball (fire), Shatter (ice: frost + frost), Undertow (water: fire + frost).
        for (const spellType of ["Fireball", "Shatter", "Undertow"] as const) {
            const { spell, bonus } = make(Spell, spellType);
            spell.setValue({ base: 40, key: "magic_power" }, slowed);
            expect(bonus(), spellType).toBe(0);
        }
    });

    it("is off when Brittle is unequipped or inactive (school lost)", () => {
        setup();
        const { spell: frostbolt, bonus } = make(Spell, "Frostbolt");
        frostbolt.setValue(SPELL_VALUES.Frostbolt.damage, slowed);
        expect(bonus()).toBe(0);

        // A Ranger (arcane, earth) has no frost school: Brittle is inactive.
        setup(["Brittle"], { character: "Ranger" });
        frostbolt.setValue(SPELL_VALUES.Frostbolt.damage, slowed);
        expect(bonus()).toBe(0);

        // Read live: equipping it back applies on the next roll.
        setup(["Brittle"]);
        frostbolt.setValue(SPELL_VALUES.Frostbolt.damage, slowed);
        expect(bonus()).toBe(BONUS);
    });
});

describe("Brittle: Frostbolt", () => {
    function cast(target: { slowed: boolean }) {
        const { spell, bonus } = make(Frostbolt, "Frostbolt");
        Object.assign(spell, {
            type: "magic",
            value: SPELL_VALUES.Frostbolt.modifiers,
            slowTintTimers: new Map(),
            scene: { time: { addEvent: vi.fn(() => ({ remove: vi.fn() })) } },
        });
        const enemy = {
            cc_duration_mult: 1,
            isSlowed: vi.fn(() => target.slowed),
            hit: vi.fn(),
            // This hit's own slow lands after the roll.
            effects: { apply: vi.fn(() => (target.slowed = true)) },
            monster: { setTint: vi.fn() },
        };
        spell.effect(enemy as never);
        return { bonus, enemy };
    }

    it("rolls against a slowed target with the bonus", () => {
        const { bonus, enemy } = cast({ slowed: true });
        expect(bonus()).toBe(BONUS);
        expect(enemy.hit).toHaveBeenCalledOnce();
    });

    it("rolls before its own slow lands: no bonus on a fresh target", () => {
        const { bonus, enemy } = cast({ slowed: false });
        expect(bonus()).toBe(0);
        expect(enemy.effects.apply).toHaveBeenCalledOnce();
    });
});

describe("Player.isCritical bonus", () => {
    const player = (critical_chance: number) =>
        Object.assign(Object.create(Player.prototype) as Player, {
            stats: { critical_chance },
        });

    it("adds the bonus points to the crit chance stat (additively)", () => {
        vi.spyOn(Math, "random").mockReturnValue(0.2); // a roll of 20
        expect(player(10).isCritical()).toBe(false);
        expect(player(10).isCritical(BONUS)).toBe(true); // 10 + 15 > 20
        expect(player(4).isCritical(BONUS)).toBe(false); // 4 + 15 < 20
    });
});
