import { afterEach, describe, it, expect, vi } from "vitest";
import type { ReactNode } from "react";
import { Provider } from "react-redux";
import { act, renderHook } from "@testing-library/react";
import store from "@store";
import { equipPassive, loadGame } from "@store/gameReducer";
import { ABILITY_SLOTS } from "@/types/game";
import type { PassiveType, SpellType } from "@/types/game";
import Boons from "@entities/UI/Boons";
import { fakeClock } from "@entities/Effects/testEffects";
import { useSpellPreview } from "./useSpellPreview";

// These fixtures sit at Lv 50 to open every passive slot; level stat gains are
// covered in gameReducer.levelStats.test.ts, so keep them out of the numbers here.
vi.mock("@/lib/levelStats", () => ({
    LEVEL_STAT_GAINS: {},
    withLevelStats: <T,>(stats: T) => stats,
}));

// Passives F7 (docs/specs/passives.md → Rules): the ability card, scroll
// tooltip and Arcanum estimates include the resolved passives, live. The town
// player's Boons re-derives game.stats on a passive swap (F2), as in play.

let boons: Boons | undefined;
afterEach(() => {
    boons?.cleanup();
    boons = undefined;
});

const slots = <T,>(...ids: (T | null)[]): (T | null)[] => [
    ...ids,
    ...Array<null>(ABILITY_SLOTS - ids.length).fill(null),
];

const wrapper = ({ children }: { children: ReactNode }) => (
    <Provider store={store}>{children}</Provider>
);

const damage = (preview: ReturnType<typeof useSpellPreview>) =>
    preview?.rows.find((row) => row.label === "Damage")?.value;

describe("useSpellPreview with passives", () => {
    it("applies passive stat % and the spell school's bonus, and follows a swap", () => {
        store.dispatch(
            loadGame({
                level: { currentLevel: 50, xpRemaining: 0, toNextLevel: 0 }, // all passive slots open
                character: "Mage",
                currentArea: "town",
                learnedSpells: { Fireball: 1, Immolate: 1 },
                abilityLoadout: slots<SpellType>("Fireball"),
                learnedPassives: ["Insight", "InnerBlaze"],
                passiveLoadout: slots<PassiveType>(),
                base_stats: { magic_power: 100, attack_power: 100 },
            })
        );
        boons = new Boons({ time: fakeClock().clock } as never, {} as never);
        const { result } = renderHook(() => useSpellPreview("Fireball", 1, "mana"), { wrapper });
        expect(damage(result.current)).toBe(100);

        // Insight: +5% magic power → 105 MP.
        act(() => {
            store.dispatch(equipPassive(0, "Insight"));
        });
        expect(damage(result.current)).toBeCloseTo(102.75);

        // Inner Blaze: +10% fire damage on top.
        act(() => {
            store.dispatch(equipPassive(1, "InnerBlaze"));
        });
        expect(damage(result.current)).toBeCloseTo(102.75 * 1.1);

        act(() => {
            store.dispatch(equipPassive(1, null));
        });
        expect(damage(result.current)).toBeCloseTo(102.75);
    });

    it("leaves a combo-school spell out of a base-school bonus", () => {
        store.dispatch(
            loadGame({
                level: { currentLevel: 50, xpRemaining: 0, toNextLevel: 0 }, // all passive slots open
                character: "Mage",
                currentArea: "town",
                learnedSpells: { Immolate: 1 },
                abilityLoadout: slots<SpellType>("Immolate"),
                learnedPassives: ["InnerBlaze"],
                passiveLoadout: slots<PassiveType>(),
                base_stats: { magic_power: 100 },
            })
        );
        boons = new Boons({ time: fakeClock().clock } as never, {} as never);
        const { result } = renderHook(() => useSpellPreview("Immolate", 1, "mana"), { wrapper });
        const before = damage(result.current);
        act(() => {
            store.dispatch(equipPassive(0, "InnerBlaze"));
        });
        expect(damage(result.current)).toBe(before);
    });

    // Resonance (#907): the card shows an arcane spell's cost 15% lower, live.
    it("shows the arcane school's cost reduction on Barrier, not on Fireball", () => {
        store.dispatch(
            loadGame({
                level: { currentLevel: 50, xpRemaining: 0, toNextLevel: 0 }, // all passive slots open
                character: "Mage",
                currentArea: "town",
                learnedSpells: { ManaShield: 1, Fireball: 1 },
                abilityLoadout: slots<SpellType>("ManaShield", "Fireball"),
                learnedPassives: ["Resonance"],
                passiveLoadout: slots<PassiveType>(),
                base_stats: { magic_power: 100, attack_power: 100 },
            })
        );
        boons = new Boons({ time: fakeClock().clock } as never, {} as never);
        const barrier = renderHook(() => useSpellPreview("ManaShield", 1, "mana"), { wrapper });
        const fireball = renderHook(() => useSpellPreview("Fireball", 1, "mana"), { wrapper });
        expect(barrier.result.current?.cost).toBe(70);
        expect(fireball.result.current?.cost).toBe(50);
        act(() => {
            store.dispatch(equipPassive(0, "Resonance"));
        });
        expect(barrier.result.current?.cost).toBe(59);
        expect(fireball.result.current?.cost).toBe(50);
    });

    // Deep Chill (#913): the card shows Frostbolt's slow 40% stronger, 50% longer.
    it("shows the frost school's slow bonuses on Frostbolt, live", () => {
        store.dispatch(
            loadGame({
                level: { currentLevel: 50, xpRemaining: 0, toNextLevel: 0 }, // all passive slots open
                character: "Mage",
                currentArea: "town",
                learnedSpells: { Frostbolt: 1 },
                abilityLoadout: slots<SpellType>("Frostbolt"),
                learnedPassives: ["DeepChill"],
                passiveLoadout: slots<PassiveType>(),
                base_stats: { magic_power: 100 },
            })
        );
        boons = new Boons({ time: fakeClock().clock } as never, {} as never);
        const { result } = renderHook(() => useSpellPreview("Frostbolt", 1, "mana"), {
            wrapper,
        });
        const value = (label: string) =>
            result.current?.rows.find((row) => row.label === label)?.value;
        expect(value("Target speed")).toBe(-50);
        expect(value("Duration")).toBe(7);
        act(() => {
            store.dispatch(equipPassive(0, "DeepChill"));
        });
        expect(value("Target speed")).toBeCloseTo(-70);
        expect(value("Duration")).toBeCloseTo(10.5);
    });

    // Inner Blaze (#910): the card shows fire damage +10% and fire boons 25%
    // longer (whole ticks), live.
    it("shows Inner Blaze's fire boon duration, live", () => {
        store.dispatch(
            loadGame({
                level: { currentLevel: 50, xpRemaining: 0, toNextLevel: 0 }, // all passive slots open
                character: "Cleric",
                currentArea: "town",
                learnedSpells: { PowerInfusion: 1 },
                abilityLoadout: slots<SpellType>("PowerInfusion"),
                learnedPassives: ["InnerBlaze"],
                passiveLoadout: slots<PassiveType>(),
                base_stats: { magic_power: 100 },
            })
        );
        boons = new Boons({ time: fakeClock().clock } as never, {} as never);
        const { result } = renderHook(() => useSpellPreview("PowerInfusion", 1, "mana"), {
            wrapper,
        });
        const duration = () => result.current?.rows.find((row) => row.label === "Duration")?.value;
        expect(duration()).toBe(15);
        act(() => {
            store.dispatch(equipPassive(0, "InnerBlaze"));
        });
        expect(duration()).toBe(19);
        act(() => {
            store.dispatch(equipPassive(0, null));
        });
        expect(duration()).toBe(15);
    });

    // Rootbound (#915): the cards show Snare Trap's root 30% longer and Summon
    // Beast's pet with 20% more attack power and max health, live.
    it("shows Rootbound's earth root and summon bonuses, live", () => {
        store.dispatch(
            loadGame({
                level: { currentLevel: 50, xpRemaining: 0, toNextLevel: 0 }, // all passive slots open
                character: "Ranger",
                currentArea: "town",
                learnedSpells: { SnareTrap: 1, SummonBeast: 1 },
                abilityLoadout: slots<SpellType>("SnareTrap", "SummonBeast"),
                learnedPassives: ["Rootbound"],
                passiveLoadout: slots<PassiveType>(),
                base_stats: { attack_power: 100 },
            })
        );
        boons = new Boons({ time: fakeClock().clock } as never, {} as never);
        const { result } = renderHook(
            () => ({
                trap: useSpellPreview("SnareTrap", 1, "energy"),
                beast: useSpellPreview("SummonBeast", 1, "energy"),
            }),
            { wrapper }
        );
        const value = (spell: "trap" | "beast", label: string) =>
            result.current[spell]?.rows.find((row) => row.label === label)?.value;
        expect(value("trap", "Root")).toBe(6);
        expect(value("beast", "Pet attack power")).toBe(40);
        expect(value("beast", "Pet max health")).toBe(200);
        act(() => {
            store.dispatch(equipPassive(0, "Rootbound"));
        });
        expect(value("trap", "Root")).toBeCloseTo(7.8);
        expect(value("beast", "Pet attack power")).toBeCloseTo(48);
        expect(value("beast", "Pet max health")).toBeCloseTo(240);
        act(() => {
            store.dispatch(equipPassive(0, null));
        });
        expect(value("trap", "Root")).toBe(6);
    });
});
