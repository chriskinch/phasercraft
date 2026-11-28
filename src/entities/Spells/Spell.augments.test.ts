import { afterEach, describe, expect, it, vi } from "vitest";
import store from "@store";
import { equipAbility, equipPassive, loadGame, readPassiveScroll } from "@store/gameReducer";
import type { GameState } from "@store/gameReducer";
import { ABILITY_SLOTS } from "@/types/game";
import type { PassiveType, SpellType } from "@/types/game";
import type { AugmentId } from "@/types/augments";
import { playerAugments, watchAugments } from "@helpers/playerAugments";
import Spell from "./Spell";

vi.mock("@entities/Weapons/Projectile", () => ({ default: vi.fn() }));
vi.mock("@services/sfx", () => ({ playSfx: vi.fn(() => true) }));

// Passives F7 (docs/specs/passives.md → Data model, Rules → Live changes): a
// spell asks the hook for the player's active augments, read live from the
// store, and a spell that caches augment-derived state watches them, released
// in cleanup(). Real store; the spell is the real prototype with a
// constructor-free fake (no Phaser boot), as in Spell.test.ts.

const slots = <T>(...ids: (T | null)[]): (T | null)[] => [
    ...ids,
    ...Array<null>(ABILITY_SLOTS - ids.length).fill(null),
];

function setup(overrides: Partial<GameState> = {}) {
    store.dispatch(
        loadGame({
            level: { currentLevel: 50, xpRemaining: 0, toNextLevel: 0 }, // all passive slots open
            character: "Mage",
            currentArea: "town",
            learnedSpells: { Fireball: 1, Frostbolt: 1 },
            abilityLoadout: slots<SpellType>("Fireball"),
            learnedPassives: [],
            passiveLoadout: slots<PassiveType>(),
            passiveScrolls: { Kindling: 1, Explosive: 1 },
            ...overrides,
        })
    );
}

interface SpellUnderTest {
    spellType?: SpellType;
    scene?: { events: { off: ReturnType<typeof vi.fn> } };
    player: { resource: { off: ReturnType<typeof vi.fn> } };
    button: { cleanup: ReturnType<typeof vi.fn> };
    hasAugment: Spell["hasAugment"];
    augmentParams: Spell["augmentParams"];
    schoolAugments: Spell["schoolAugments"];
    watchAugments(fn: (augments: AugmentId[]) => void): void;
    cleanup(): void;
}

function makeSpell(spellType?: SpellType): SpellUnderTest {
    const spell = Object.create(Spell.prototype) as SpellUnderTest;
    spell.spellType = spellType;
    spell.scene = { events: { off: vi.fn() } };
    spell.player = { resource: { off: vi.fn() } };
    spell.button = { cleanup: vi.fn() };
    return spell;
}

const releases: (() => void)[] = [];
afterEach(() => {
    for (const release of releases.splice(0)) release();
});

describe("watchAugments", () => {
    it("reports augment changes from a mid-run read, a town swap and a loadout change", () => {
        setup({ currentArea: "forest" });
        const fn = vi.fn();
        releases.push(watchAugments(fn));
        expect(fn).not.toHaveBeenCalled();

        store.dispatch(readPassiveScroll("Kindling"));
        expect(fn).toHaveBeenLastCalledWith(["kindling"]);
        expect(playerAugments()).toEqual(["kindling"]);

        // Legendary: active while Fireball is slotted.
        store.dispatch(readPassiveScroll("Explosive"));
        expect(fn).toHaveBeenLastCalledWith(["kindling", "explosive"]);
        expect(fn).toHaveBeenCalledTimes(2);
    });

    it("follows the named ability in and out of the loadout, once per change", () => {
        setup({
            learnedPassives: ["Explosive"],
            passiveLoadout: slots<PassiveType>("Explosive"),
        });
        const fn = vi.fn();
        releases.push(watchAugments(fn, { init: true }));
        expect(fn).toHaveBeenLastCalledWith(["explosive"]);

        store.dispatch(equipAbility(0, "Frostbolt"));
        expect(fn).toHaveBeenLastCalledWith([]);
        store.dispatch(equipAbility(1, "Fireball"));
        expect(fn).toHaveBeenLastCalledWith(["explosive"]);
        // A loadout change that keeps the augments notifies nothing.
        store.dispatch(equipAbility(2, "Frostbolt"));
        expect(fn).toHaveBeenCalledTimes(3);
    });

    it("stops after its release", () => {
        setup({ learnedPassives: ["Kindling"] });
        const fn = vi.fn();
        const release = watchAugments(fn);
        release();
        release();
        store.dispatch(equipPassive(0, "Kindling"));
        expect(fn).not.toHaveBeenCalled();
    });
});

describe("Spell augment hook", () => {
    it("reads the active augments live", () => {
        setup({ learnedPassives: ["Kindling", "Explosive"] });
        const spell = makeSpell("Fireball");
        expect(spell.hasAugment("explosive")).toBe(false);
        expect(spell.augmentParams("explosive")).toBeNull();

        store.dispatch(equipPassive(0, "Explosive"));
        expect(spell.hasAugment("explosive")).toBe(true);
        expect(spell.augmentParams("explosive")).toEqual({ splashPct: 60, splashRadius: 70 });

        // Inactive (ability unslotted): off.
        store.dispatch(equipAbility(0, null));
        expect(spell.hasAugment("explosive")).toBe(false);
    });

    it("lists the epic augments of its own exact school", () => {
        setup({
            learnedPassives: ["Kindling"],
            passiveLoadout: slots<PassiveType>("Kindling"),
        });
        expect(makeSpell("Fireball").schoolAugments()).toEqual(["kindling"]);
        expect(makeSpell("Frostbolt").schoolAugments()).toEqual([]);
        // Immolate is flare (fire × fire): not a fire spell.
        expect(makeSpell("Immolate").schoolAugments()).toEqual([]);
        expect(makeSpell().schoolAugments()).toEqual([]);
    });

    it("releases its augment watchers in cleanup(), idempotently", () => {
        setup({ learnedPassives: ["Kindling"] });
        const spell = makeSpell("Fireball");
        const fn = vi.fn();
        spell.watchAugments(fn);

        store.dispatch(equipPassive(0, "Kindling"));
        expect(fn).toHaveBeenCalledWith(["kindling"]);

        spell.cleanup();
        spell.cleanup();
        store.dispatch(equipPassive(0, null));
        expect(fn).toHaveBeenCalledTimes(1);
    });
});
