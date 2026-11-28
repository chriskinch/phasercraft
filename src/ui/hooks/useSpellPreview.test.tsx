import { afterEach, describe, it, expect } from "vitest";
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
});
