import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import store from "@store";
import { equipPassive, loadGame } from "@store/gameReducer";
import type { GameState } from "@store/gameReducer";
import { ABILITY_SLOTS } from "@/types/game";
import type { PassiveType, SpellLevel, SpellType } from "@/types/game";
import { SPELL_VALUES } from "@/lib/spellValues";
import { playerEffectBonuses, watchEffectBonuses } from "@helpers/playerEffectBonuses";
import Spell from "./Spell";
import Heal from "./Heal";
import Smite from "./Smite";
import ManaShield from "./ManaShield";
import Enrage from "./Enrage";
import Immolate from "./Immolate";
import Faith from "./Faith";
import Invocation from "./Invocation";
import Entangle from "./Entangle";
import Consecration from "./Consecration";

vi.mock("@entities/Weapons/Projectile", () => ({ default: vi.fn() }));
vi.mock("@services/sfx", () => ({ playSfx: vi.fn(() => true) }));

// Passives S2 (docs/specs/passives.md → Seams, Rules): healing done scales the
// heals, shield strength the shields, and effect duration the boons, DoTs/HoTs
// and CC the player's spells apply (whole ticks for ticking effects). Read live
// from the real store; spells are the real prototypes with constructor-free
// fakes (no Phaser boot), as in Spell.augments.test.ts.

const slots = (...ids: PassiveType[]): (PassiveType | null)[] => [
    ...ids,
    ...Array<null>(ABILITY_SLOTS - ids.length).fill(null),
];

function setup(passives: PassiveType[] = [], overrides: Partial<GameState> = {}) {
    store.dispatch(
        loadGame({
            level: { currentLevel: 50, xpRemaining: 0, toNextLevel: 0 }, // all passive slots open
            character: "Cleric",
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

// The real prototype with what setValue / applyLevel read.
function make<T extends Spell>(Class: abstract new (...args: never[]) => T, spellType: SpellType) {
    const spell = Object.create(Class.prototype) as T & Record<string, unknown>;
    Object.assign(spell, {
        spellType,
        level: 1 as SpellLevel,
        // Banes applied to game.stats: a fixed 100 magic power here.
        player: { banes: { modify: () => ({ magic_power: 100 }) }, isCritical: () => false },
        setVisible: vi.fn(),
    });
    return spell;
}

// What one cast of `spell` heals (or shields) `target` for.
function healed(spell: Heal | Smite) {
    const target = { health: { adjustValue: vi.fn() } };
    Object.assign(spell, { player: { ...spell.player, ...target }, type: "heal" });
    (spell as unknown as { scene: unknown }).scene = { add: { existing: vi.fn() } };
    if (spell instanceof Heal) spell.effect(target as never);
    return target.health.adjustValue.mock.calls.map(([amount]) => amount as number);
}

describe("healing done (Sanctity)", () => {
    it("scales a Heal cast by +15%", () => {
        const [plain] = healed(make(Heal, "Heal"));
        setup(["Sanctity"]);
        const [boosted] = healed(make(Heal, "Heal"));
        expect(boosted).toBeCloseTo(plain! * 1.15);
    });

    it("scales Smite's heal but not its damage", () => {
        const smite = make(Smite, "Smite");
        const damage = () => smite.setValue(SPELL_VALUES.Smite.damage).amount;
        const heal = () => smite.setValue(SPELL_VALUES.Smite.healing).amount;
        const [plainDamage, plainHeal] = [damage(), heal()];
        setup(["Sanctity"]);
        expect(damage()).toBe(plainDamage);
        expect(heal()).toBeCloseTo(plainHeal * 1.15);
    });
});

describe("shield strength (Aegis Lore)", () => {
    it("scales a Mana Shield by +15%", () => {
        const cast = () => {
            const spell = make(ManaShield, "ManaShield");
            const shield = { adjustValue: vi.fn(), getValue: () => 0, on: vi.fn(), once: vi.fn() };
            spell.effect({ shield } as never);
            return shield.adjustValue.mock.calls[0]![0] as number;
        };
        const plain = cast();
        setup(["AegisLore"]);
        expect(cast()).toBeCloseTo(plain * 1.15);
        setup(["Sanctity"]);
        expect(cast()).toBe(plain);
    });
});

describe("effect duration (Lingering Arts, Patience)", () => {
    const enrage = () => {
        const spell = make(Enrage, "Enrage");
        Object.assign(spell, {
            baseDuration: SPELL_VALUES.Enrage.duration,
            baseValue: SPELL_VALUES.Enrage.modifiers,
        });
        spell.applyLevel();
        return spell;
    };

    it("extends a non-ticking boon exactly", () => {
        expect(enrage().duration).toBe(5);
        setup(["LingeringArts"]);
        expect(enrage().duration).toBeCloseTo(5.4);
        setup(["Patience"]);
        expect(enrage().duration).toBeCloseTo(5.75);
        setup(["LingeringArts", "Patience"]);
        expect(enrage().duration).toBeCloseTo(6.15);
    });

    it("extends a DoT in whole ticks: Immolate 5 s / 0.5 s at +15% → 6 s", () => {
        const burn = () => {
            const spell = make(Immolate, "Immolate");
            spell.applyLevel();
            return spell.burnDuration;
        };
        expect(burn()).toBe(5);
        setup(["Patience"]);
        expect(burn()).toBe(6);
        expect(burn() / SPELL_VALUES.Immolate.interval).toBe(12);
    });

    it("extends a HoT in whole ticks: Faith 10 s / 2 s at +8% → 12 s, Entangle 4 → 5 ticks", () => {
        const faith = () => {
            const spell = make(Faith, "Faith");
            Object.assign(spell, { frequency: SPELL_VALUES.Faith.interval });
            spell.applyLevel();
            return spell.duration;
        };
        const entangle = () => {
            const spell = make(Entangle, "Entangle");
            spell.applyLevel();
            return spell.hotTicks;
        };
        expect([faith(), entangle()]).toEqual([10, 4]);
        setup(["LingeringArts"]);
        expect([faith(), entangle()]).toEqual([12, 5]);
    });

    it("extends Consecration's zone in whole ticks: 15 s / 1 s at +8% → 17 s", () => {
        const zone = () => {
            const spell = make(Consecration, "Consecration");
            spell.applyLevel();
            return spell.lifespan;
        };
        expect(zone()).toBe(15);
        setup(["LingeringArts"]);
        expect(zone()).toBe(17);
    });

    it("extends a per-second boon and its channel in whole ticks: Invocation 5 s at +8% → 5.5 s", () => {
        setup(["LingeringArts"]);
        const spell = make(Invocation, "Invocation");
        Object.assign(spell, { baseDuration: SPELL_VALUES.Invocation.duration, baseValue: {} });
        spell.applyLevel();
        expect(spell.duration).toBe(5.5);
        expect(spell.channelDuration).toBe(5.5);
    });

    it("re-derives a spell's durations live when a passive is equipped or removed", () => {
        setup([], { learnedPassives: ["Patience"] });
        const spell = enrage();
        (spell as unknown as { watchEffectDurations(): void }).watchEffectDurations();
        const setLevel = vi.spyOn(spell, "setLevel");
        store.dispatch(equipPassive(0, "Patience"));
        expect(setLevel).toHaveBeenCalledWith(1);
        expect(spell.duration).toBeCloseTo(5.75);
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
        store.dispatch(equipPassive(0, "Patience"));
        expect(setLevel).not.toHaveBeenCalled();
    });
});

describe("watchEffectBonuses", () => {
    it("reports only real changes of the bonuses", () => {
        setup([], { learnedPassives: ["Sanctity", "Insight"] });
        const fn = vi.fn();
        releases.push(watchEffectBonuses(fn));
        expect(fn).not.toHaveBeenCalled();
        store.dispatch(equipPassive(0, "Insight"));
        expect(fn).not.toHaveBeenCalled();
        store.dispatch(equipPassive(1, "Sanctity"));
        expect(fn).toHaveBeenLastCalledWith({ durationPct: 0, healingPct: 15, shieldPct: 0 });
        expect(playerEffectBonuses().healingPct).toBe(15);
        expect(fn).toHaveBeenCalledTimes(1);
    });
});
