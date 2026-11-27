import { afterEach, describe, expect, it, vi } from "vitest";
import store from "@store";
import { equipPassive, loadGame, readPassiveScroll } from "@store/gameReducer";
import type { GameState } from "@store/gameReducer";
import { ABILITY_SLOTS } from "@/types/game";
import type { PassiveType, SpellType } from "@/types/game";
import Spell from "./Spell";

vi.mock("@entities/Weapons/Projectile", () => ({ default: vi.fn() }));
vi.mock("@services/sfx", () => ({ playSfx: vi.fn(() => true) }));

// Passives S3 (#904, docs/specs/passives.md → Data model, Rules → Live
// changes): a spell's cost and effective cooldown take the equipped passives'
// `cost_reduction` / `cooldown_reduction` (whole percent), and re-read them live
// when a passive is learned mid-run or swapped in town. Real store; the spell is
// the real prototype with a constructor-free fake (no Phaser boot), as in
// Spell.test.ts.

const slots = <T>(...ids: (T | null)[]): (T | null)[] => [
    ...ids,
    ...Array<null>(ABILITY_SLOTS - ids.length).fill(null),
];

function setup(overrides: Partial<GameState> = {}) {
    store.dispatch(
        loadGame({
            level: { currentLevel: 50, xpRemaining: 0, toNextLevel: 0 }, // all passive slots open
            character: "Mage",
            currentArea: "forest",
            learnedSpells: { Fireball: 1 },
            abilityLoadout: slots<SpellType>("Fireball"),
            learnedPassives: [],
            passiveLoadout: slots<PassiveType>(),
            passiveScrolls: { Thrift: 1, ArcaneFlow: 1 },
            ...overrides,
        })
    );
}

interface Counter {
    config: {
        to: number;
        onUpdate: (tween: { getValue(): number }) => void;
        onComplete: () => void;
    };
    elapsed: number;
    getValue(): number;
}

type SpellUnderTest = Spell & { counters: Counter[] };

function makeSpell(resource = "mana", mana = 1000): SpellUnderTest {
    const spell = Object.create(Spell.prototype) as SpellUnderTest;
    const counters: Counter[] = [];
    Object.assign(spell, {
        counters,
        slotState: "primary",
        cost: { rage: 30, mana: 50, energy: 40 },
        cooldown: 30,
        energyCooldown: 10,
        enabled: false,
        watchingResource: true,
        scene: {
            events: { off: vi.fn() },
            tweens: {
                addCounter: (config: Counter["config"]) => {
                    const counter: Counter = {
                        config,
                        elapsed: 0,
                        getValue: () => counter.elapsed,
                    };
                    counters.push(counter);
                    return counter;
                },
            },
        },
        player: {
            resource: { name: resource, getValue: () => mana, on: vi.fn(), off: vi.fn() },
        },
        button: {
            cleanup: vi.fn(),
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

const spells: Spell[] = [];
afterEach(() => {
    for (const spell of spells.splice(0)) spell.cleanup();
});

describe("Spell: passive cost and cooldown (S3)", () => {
    it("charges the full cost and cooldown with no passives", () => {
        setup();
        const spell = makeSpell();
        spell.refreshPassives();
        expect(spell.typedCost).toBe(50);
        expect(spell.effectiveCooldown).toBe(30);
    });

    it("Thrift cuts the cast cost 5% in the current resource", () => {
        setup({ learnedPassives: ["Thrift"], passiveLoadout: slots<PassiveType>("Thrift") });
        const mana = makeSpell("mana");
        mana.refreshPassives();
        expect(mana.typedCost).toBe(47); // 47.5, rounded down
        const rage = makeSpell("rage");
        rage.refreshPassives();
        expect(rage.typedCost).toBe(28); // 28.5
        expect(rage.effectiveCooldown).toBe(30);
    });

    it("Arcane Flow cuts the effective cooldown 6%, energy cooldown too", () => {
        setup({
            learnedPassives: ["ArcaneFlow"],
            passiveLoadout: slots<PassiveType>("ArcaneFlow"),
        });
        const mana = makeSpell("mana");
        mana.refreshPassives();
        expect(mana.effectiveCooldown).toBeCloseTo(28.2);
        expect(mana.typedCost).toBe(50);
        const energy = makeSpell("energy");
        energy.refreshPassives();
        expect(energy.effectiveCooldown).toBeCloseTo(9.4);
    });

    it("re-prices live on a mid-run read and a town unequip, until cleanup", () => {
        setup();
        const spell = makeSpell("mana", 48);
        spells.push(spell);
        spell.refreshPassives();
        spell.watchPassives();
        expect(spell.typedCost).toBe(50);
        expect(spell.checkResource()).toBe(false);

        // Learned mid-run: auto-equips, and the cheaper cast is affordable now.
        store.dispatch(readPassiveScroll("Thrift"));
        expect(spell.typedCost).toBe(47);
        expect(spell.enabled).toBe(true);
        store.dispatch(readPassiveScroll("ArcaneFlow"));
        expect(spell.effectiveCooldown).toBeCloseTo(28.2);

        // Swapped out in town: back to full price, and unaffordable again.
        store.dispatch(loadGame({ ...store.getState().game, currentArea: "town" }));
        store.dispatch(equipPassive(0, null));
        expect(spell.typedCost).toBe(50);
        expect(spell.enabled).toBe(false);

        spell.cleanup();
        store.dispatch(equipPassive(0, "Thrift"));
        expect(spell.typedCost).toBe(50);
    });

    it("starts a cooldown at the reduced length, counting whole seconds up", () => {
        setup({
            learnedPassives: ["ArcaneFlow"],
            passiveLoadout: slots<PassiveType>("ArcaneFlow"),
        });
        const spell = makeSpell();
        spell.refreshPassives();
        spell.cooldownTimer = spell.setCooldown() as never;
        const [counter] = spell.counters;
        expect(counter!.config.to).toBeCloseTo(28.2);
        counter!.config.onUpdate({ getValue: () => 0.5 });
        expect(spell.button.setCooldownText).toHaveBeenLastCalledWith(28);
        counter!.elapsed = 28;
        expect(spell.checkCooldown()).toBe(false);
        counter!.elapsed = 28.2;
        expect(spell.checkCooldown()).toBe(true);
    });

    it("a running cooldown finishes at its own length when the reduction drops mid-run", () => {
        setup({
            learnedPassives: ["ArcaneFlow"],
            passiveLoadout: slots<PassiveType>("ArcaneFlow"),
        });
        const spell = makeSpell();
        spell.refreshPassives();
        spell.cooldownTimer = spell.setCooldown() as never;
        const [counter] = spell.counters;

        // The passive goes (e.g. a loadout change): the next cast cools 30 s,
        // but the counter started at 28.2 s stops there and still frees the slot.
        store.dispatch(
            loadGame({ ...store.getState().game, passiveLoadout: slots<PassiveType>() })
        );
        spell.refreshPassives();
        expect(spell.effectiveCooldown).toBe(30);
        counter!.elapsed = 28.2;
        expect(spell.checkCooldown()).toBe(true);
    });

    it("a cooldown cut mid-run keeps its start length: readiness, text and overlay end together", () => {
        setup();
        const spell = makeSpell();
        spell.refreshPassives();
        spell.watchPassives();
        spells.push(spell);
        spell.cooldownTimer = spell.setCooldown() as never;
        const [counter] = spell.counters;
        const button = vi.mocked(spell.button);
        button.hideCooldown.mockClear();
        const tick = (elapsed: number) => {
            counter!.elapsed = elapsed;
            counter!.config.onUpdate({ getValue: () => elapsed });
        };

        tick(10);
        // Learned mid-run: the live cooldown drops to 28.2 s for the next cast.
        store.dispatch(readPassiveScroll("ArcaneFlow"));
        expect(spell.effectiveCooldown).toBeCloseTo(28.2);
        expect(button.hideCooldown).not.toHaveBeenCalled();

        // Past the new length: still counting, still on cooldown, overlay up.
        tick(28.5);
        expect(spell.checkCooldown()).toBe(false);
        expect(button.setCooldownText).toHaveBeenLastCalledWith(2);
        tick(29.9);
        expect(spell.checkCooldown()).toBe(false);
        expect(button.setCooldownText).toHaveBeenLastCalledWith(1);
        expect(button.hideCooldown).not.toHaveBeenCalled();
        expect(spell.enabled).toBe(false);

        // The counter's own end (30 s): ready, overlay hidden, enabled at once.
        tick(30);
        expect(spell.checkCooldown()).toBe(true);
        counter!.config.onComplete();
        expect(button.hideCooldown).toHaveBeenCalledTimes(1);
        expect(spell.enabled).toBe(true);

        // The next cast uses the reduced length.
        spell.cooldownTimer = spell.setCooldown() as never;
        expect(spell.counters[1]!.config.to).toBeCloseTo(28.2);
    });
});
