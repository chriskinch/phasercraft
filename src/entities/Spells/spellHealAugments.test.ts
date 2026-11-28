import { afterEach, describe, expect, it, vi } from "vitest";
import store from "@store";
import { loadGame } from "@store/gameReducer";
import { ABILITY_SLOTS } from "@/types/game";
import type { PassiveType, SpellType } from "@/types/game";
import type { PlayerName } from "@entities/Player/AssignClass";
import type Player from "@entities/Player/Player";
import Heal from "./Heal";
import Smite from "./Smite";
import { applySpellHealAugments, healFromSpell } from "./spellHealAugments";
import type { SpellHealTarget } from "./spellHealAugments";

vi.mock("@entities/Weapons/Projectile", () => ({ default: vi.fn() }));
vi.mock("@services/sfx", () => ({ playSfx: vi.fn(() => true) }));

// Radiance (#911, docs/specs/passives.md → Augment hook pattern): overhealing
// from light spells becomes a shield, capped at 10% max HP. Real store and
// resolver; the healed player is a fake at the Player seam (no Phaser boot).

const slots = <T>(...ids: (T | null)[]): (T | null)[] => [
    ...ids,
    ...Array<null>(ABILITY_SLOTS - ids.length).fill(null),
];

function equip(passives: PassiveType[], character: PlayerName = "Cleric") {
    store.dispatch(
        loadGame({
            level: { currentLevel: 50, xpRemaining: 0, toNextLevel: 0 }, // all passive slots open
            character,
            currentArea: "forest",
            learnedSpells: {},
            abilityLoadout: slots<SpellType>(),
            learnedPassives: passives,
            passiveLoadout: slots(...passives),
        })
    );
}

afterEach(() => {
    equip([]);
    vi.restoreAllMocks();
});

// A player at 1000 max HP whose next heal overflows by `overheal`, with a
// shield of `shield`.
function makeTarget(overheal: number, shield = 0) {
    const pool = { value: shield };
    const target = {
        health: { stats: { max: 1000 }, adjustValue: vi.fn(() => overheal) },
        shield: {
            getValue: () => pool.value,
            setValue: vi.fn((value: number) => {
                pool.value = value;
            }),
        },
    };
    return { target, pool, player: target as unknown as SpellHealTarget };
}

const heal = (spellType: SpellType | undefined, overheal: number, shield = 0) => {
    const made = makeTarget(overheal, shield);
    applySpellHealAugments({ spellType, target: made.player, overheal });
    return made;
};

describe("applySpellHealAugments (Radiance)", () => {
    it.each<SpellType>(["Heal", "Faith", "Smite"])(
        "a light spell's overheal (%s) becomes a shield",
        (spellType) => {
            equip(["Radiance"]);
            const { pool, target } = heal(spellType, 40);
            expect(target.shield.setValue).toHaveBeenCalledExactlyOnceWith(40);
            expect(pool.value).toBe(40);
        }
    );

    it("caps the shield at 10% max HP", () => {
        equip(["Radiance"]);
        expect(heal("Heal", 400).pool.value).toBe(100);
        // Tops an existing shield up to the cap, no further.
        expect(heal("Heal", 80, 60).pool.value).toBe(100);
        expect(heal("Heal", 20, 60).pool.value).toBe(80);
    });

    it("never lowers a bigger shield already up", () => {
        equip(["Radiance"]);
        const { pool, target } = heal("Heal", 50, 300);
        expect(target.shield.setValue).not.toHaveBeenCalled();
        expect(pool.value).toBe(300);
    });

    it("grants nothing for a heal that does not overflow", () => {
        equip(["Radiance"]);
        expect(heal("Heal", 0).target.shield.setValue).not.toHaveBeenCalled();
    });

    it.each<SpellType>(["Consecration", "Absolution", "SecondDawn", "SiphonSoul"])(
        "a non-light heal (%s: fire, holy and divine combos, dark) grants no shield",
        (spellType) => {
            equip(["Radiance"]);
            expect(heal(spellType, 40).target.shield.setValue).not.toHaveBeenCalled();
        }
    );

    it("does nothing without Radiance, or when it is inactive (school lost)", () => {
        equip(["Devotion"]);
        expect(heal("Heal", 40).target.shield.setValue).not.toHaveBeenCalled();
        // Mage has no light school: the equipped epic is inactive.
        equip(["Radiance"], "Mage");
        expect(heal("Heal", 40).target.shield.setValue).not.toHaveBeenCalled();
    });

    it("reads no augments without an overheal or a registry entry", () => {
        equip(["Radiance"]);
        const augments = vi.fn(() => ["radiance" as const]);
        const { player } = makeTarget(40);
        applySpellHealAugments({ spellType: "Heal", target: player, overheal: 0 }, augments);
        applySpellHealAugments({ spellType: undefined, target: player, overheal: 40 }, augments);
        expect(augments).not.toHaveBeenCalled();
    });
});

describe("healFromSpell", () => {
    it("heals as before, then shields the spell's own player from the overheal", () => {
        equip(["Radiance"]);
        const { target, pool, player } = makeTarget(30);
        healFromSpell({ spellType: "Heal", player: player as Player }, player, 120, true, "heal");
        expect(target.health.adjustValue).toHaveBeenCalledExactlyOnceWith(120, "heal", true);
        expect(pool.value).toBe(30);
    });

    it("runs no augments when the healed target is not the spell's player", () => {
        equip(["Radiance"]);
        const { target, player } = makeTarget(30);
        const other = makeTarget(0).player as Player;
        healFromSpell({ spellType: "Heal", player: other }, player, 120);
        expect(target.health.adjustValue).toHaveBeenCalledExactlyOnceWith(120, "heal", undefined);
        expect(target.shield.setValue).not.toHaveBeenCalled();
    });
});

// The real light spells, at the Spell seam (setValue stubbed, no Phaser boot).
describe("Radiance end to end (real spells)", () => {
    function cast<T extends Heal | Smite>(Kind: { prototype: T }, spellType: SpellType) {
        const made = makeTarget(25);
        const spell = Object.assign(Object.create(Kind.prototype) as T, {
            spellType,
            type: "heal",
            player: made.player,
            setValue: () => ({ amount: 100, crit: false }),
        });
        return { ...made, spell };
    }

    it("Heal at full health shields the player for its overheal", () => {
        equip(["Radiance"]);
        const { spell, player, pool, target } = cast(Heal, "Heal");
        spell.effect(player as unknown as Player);
        expect(target.health.adjustValue).toHaveBeenCalledExactlyOnceWith(100, "heal", false);
        expect(pool.value).toBe(25);
    });

    it("Radiant Strike's self-heal shields the player; without Radiance it does not", () => {
        equip(["Radiance"]);
        const enemy = { hit: vi.fn() };
        const first = cast(Smite, "Smite");
        first.spell.effect(enemy as never);
        expect(first.pool.value).toBe(25);
        expect(enemy.hit).toHaveBeenCalledOnce();

        equip([]);
        const second = cast(Smite, "Smite");
        second.spell.effect(enemy as never);
        expect(second.pool.value).toBe(0);
    });
});
