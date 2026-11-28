import { afterEach, describe, expect, it, vi } from "vitest";
import { playerAugments } from "@helpers/playerAugments";
import store from "@store";
import { loadGame } from "@store/gameReducer";
import { ABILITY_SLOTS } from "@/types/game";
import type { PassiveType, SlotState, SpellType } from "@/types/game";
import type { PlayerName } from "@entities/Player/AssignClass";
import Player from "@entities/Player/Player";
import Spell from "./Spell";
import { applySpellCastAugments } from "./spellCastAugments";
import type { SpellCastSlot } from "./spellCastAugments";

vi.mock("@entities/Weapons/Projectile", () => ({ default: vi.fn() }));
vi.mock("@services/sfx", () => ({ playSfx: vi.fn(() => true) }));

// Leyline (#908, docs/specs/passives.md → Augment hook pattern): casting an
// arcane spell takes 0.5 s off the other slotted arcane spells' cooldowns,
// floored at ready. Real store and resolver; the spells are fakes at the Spell
// seam, or the real prototype with fake counters (no Phaser boot).

const slots = <T>(...ids: (T | null)[]): (T | null)[] => [
    ...ids,
    ...Array<null>(ABILITY_SLOTS - ids.length).fill(null),
];

function equip(passives: PassiveType[], character: PlayerName = "Mage") {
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

const fakeSlot = (spellType?: SpellType) => ({ spellType, reduceCooldown: vi.fn() });

// Casts `cast` with `others` slotted beside it; returns the slots.
function cast(spellType: SpellType, ...others: (SpellType | undefined)[]) {
    const spell = fakeSlot(spellType);
    const rest = others.map(fakeSlot);
    applySpellCastAugments(spell, [spell, ...rest], playerAugments);
    return { spell, rest };
}

describe("applySpellCastAugments (Leyline)", () => {
    it("an arcane cast takes 0.5 s off every other arcane spell, not the cast one", () => {
        equip(["Leyline"]);
        const { spell, rest } = cast("Focus", "ManaShield", "Invocation");
        expect(spell.reduceCooldown).not.toHaveBeenCalled();
        for (const other of rest) expect(other.reduceCooldown).toHaveBeenCalledExactlyOnceWith(0.5);
    });

    it.each<SpellType>(["Fireball", "Frostbolt", "ForkedBolt"])(
        "a non-arcane spell (%s: fire, frost, lightning combo) is left alone",
        (other) => {
            equip(["Leyline"]);
            const { rest } = cast("Focus", other);
            expect(rest[0]!.reduceCooldown).not.toHaveBeenCalled();
        }
    );

    it.each<SpellType>(["Fireball", "ForkedBolt"])(
        "casting a non-arcane spell (%s) cuts nothing",
        (spell) => {
            equip(["Leyline"]);
            const { rest } = cast(spell, "Focus", "ManaShield");
            for (const other of rest) expect(other.reduceCooldown).not.toHaveBeenCalled();
        }
    );

    it("does nothing without Leyline, or when it is inactive (school lost)", () => {
        equip(["Resonance"]);
        expect(cast("Focus", "ManaShield").rest[0]!.reduceCooldown).not.toHaveBeenCalled();
        // Occultist has no arcane school: the equipped epic is inactive.
        equip(["Leyline"], "Occultist");
        expect(cast("Focus", "ManaShield").rest[0]!.reduceCooldown).not.toHaveBeenCalled();
    });

    it("ignores a slot with no registry entry, and reads no augments for one", () => {
        equip(["Leyline"]);
        const augments = vi.fn(playerAugments);
        const spell = fakeSlot();
        const other = fakeSlot("ManaShield");
        applySpellCastAugments(spell, [spell, other], augments);
        expect(augments).not.toHaveBeenCalled();
        expect(cast("Focus", undefined).rest[0]!.reduceCooldown).not.toHaveBeenCalled();
    });
});

// Spell.reduceCooldown: the real prototype with fake counters.

interface Counter {
    config: {
        from: number;
        to: number;
        duration: number;
        onUpdate: (tween: { getValue(): number }) => void;
        onComplete: () => void;
    };
    elapsed: number;
    getValue(): number;
    stop: ReturnType<typeof vi.fn>;
}

type SpellUnderTest = Spell & {
    counters: Counter[];
    button: Record<string, ReturnType<typeof vi.fn>>;
};

function makeSpell(spellType: SpellType, cooldown = 10): SpellUnderTest {
    const spell = Object.create(Spell.prototype) as SpellUnderTest;
    const counters: Counter[] = [];
    Object.assign(spell, {
        counters,
        spellType,
        slotState: "primary" as SlotState,
        cost: { rage: 0, mana: 0, energy: 0 },
        typedCost: 0,
        cooldown,
        energyCooldown: cooldown,
        enabled: false,
        watchingResource: true,
        passiveMods: {},
        scene: {
            events: { off: vi.fn() },
            tweens: {
                addCounter: (config: Counter["config"]) => {
                    // A fresh counter reads 0 until its first update, as in Phaser.
                    const counter: Counter = {
                        config,
                        elapsed: 0,
                        getValue: () => counter.elapsed,
                        stop: vi.fn(),
                    };
                    counters.push(counter);
                    return counter;
                },
            },
        },
        player: {
            resource: { name: "mana", getValue: () => 1000, on: vi.fn(), off: vi.fn() },
            casting: { notifyDisabled: vi.fn() },
        },
        button: {
            showCooldown: vi.fn(),
            hideCooldown: vi.fn(),
            setCooldownText: vi.fn(),
            setEnabled: vi.fn(),
            setEvents: vi.fn(),
            out: vi.fn(),
        },
    });
    return spell;
}

// Starts `spell`'s cooldown and runs it `elapsed` seconds.
function coolingFor(spell: SpellUnderTest, elapsed: number): Counter {
    spell.cooldownTimer = spell.setCooldown();
    const counter = spell.counters.at(-1)!;
    counter.elapsed = elapsed;
    return counter;
}

describe("Spell.reduceCooldown", () => {
    it("takes the cut off what is left, keeping the length", () => {
        const spell = makeSpell("ManaShield");
        const first = coolingFor(spell, 3);
        spell.reduceCooldown(0.5);
        expect(first.stop).toHaveBeenCalled();
        const next = spell.counters.at(-1)!;
        expect(spell.cooldownTimer).toBe(next);
        expect(next.config).toMatchObject({ from: 3.5, to: 10, duration: 6500 });
        expect(spell.button.setCooldownText).toHaveBeenLastCalledWith(7); // 6.5 s, rounded up
        // Still cooling down, from its first frame.
        expect(spell.checkCooldown()).toBe(false);
    });

    it("cuts stack per cast, even before the restarted counter's first update", () => {
        const spell = makeSpell("ManaShield");
        coolingFor(spell, 3);
        spell.reduceCooldown(0.5);
        spell.reduceCooldown(0.5);
        expect(spell.counters.at(-1)!.config).toMatchObject({ from: 4, to: 10 });
    });

    it("floors at 0: a cut past what is left ends the cooldown now", () => {
        const spell = makeSpell("ManaShield");
        const first = coolingFor(spell, 9.75);
        spell.reduceCooldown(0.5);
        expect(first.stop).toHaveBeenCalled();
        expect(spell.counters).toHaveLength(1);
        expect(spell.cooldownTimer).toBeUndefined();
        expect(spell.checkCooldown()).toBe(true);
        expect(spell.button.hideCooldown).toHaveBeenCalled();
        expect(spell.enabled).toBe(true);
    });

    it("leaves a spell that is not cooling down, or already done, untouched", () => {
        const idle = makeSpell("ManaShield");
        idle.reduceCooldown(0.5);
        expect(idle.counters).toHaveLength(0);
        expect(idle.cooldownTimer).toBeUndefined();

        const done = makeSpell("ManaShield");
        const counter = coolingFor(done, 10);
        done.reduceCooldown(0.5);
        expect(counter.stop).not.toHaveBeenCalled();
        expect(done.cooldownTimer).toBe(counter);
    });

    it("also cuts a primary cooldown parked behind its alternate", () => {
        const spell = makeSpell("ManaShield");
        // parkedCooldown is private: reached through a view.
        const slot = spell as unknown as { parkedCooldown?: Counter };
        const parked = coolingFor(spell, 2);
        spell.cooldownTimer = undefined;
        slot.parkedCooldown = parked;
        spell.slotState = "alternate";
        spell.reduceCooldown(0.5);
        expect(slot.parkedCooldown).toBe(spell.counters.at(-1));
        expect(slot.parkedCooldown!.config).toMatchObject({ from: 2.5, to: 10 });
        // Parked: the live button is not touched.
        expect(spell.button.setCooldownText).not.toHaveBeenCalled();
    });
});

describe("Leyline end to end (real spells)", () => {
    it("an arcane cast cuts another arcane spell's cooldown; fire is left alone", () => {
        equip(["Leyline"]);
        const focus = makeSpell("Focus");
        const shield = makeSpell("ManaShield");
        const fireball = makeSpell("Fireball");
        const shieldCounter = coolingFor(shield, 1);
        const fireCounter = coolingFor(fireball, 1);
        const spells: SpellCastSlot[] = [focus, shield, fireball];
        applySpellCastAugments(focus, spells, playerAugments);
        expect(shieldCounter.stop).toHaveBeenCalled();
        expect(shield.counters.at(-1)!.config).toMatchObject({ from: 1.5, to: 10 });
        expect(fireCounter.stop).not.toHaveBeenCalled();
        expect(fireball.cooldownTimer).toBe(fireCounter);
    });
});

describe("Player.spellCastAugments", () => {
    it("runs the hook for the cast against the player's slotted spells", () => {
        equip(["Leyline"]);
        const focus = fakeSlot("Focus");
        const shield = fakeSlot("ManaShield");
        const player = { spells: [focus, shield] } as unknown as Player;
        Player.prototype.spellCastAugments.call(player, focus as unknown as Spell);
        expect(shield.reduceCooldown).toHaveBeenCalledExactlyOnceWith(0.5);
        expect(focus.reduceCooldown).not.toHaveBeenCalled();
    });
});
