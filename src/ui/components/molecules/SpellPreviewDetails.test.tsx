import { afterEach, describe, expect, it, vi } from "vitest";
import { act, screen, within } from "@testing-library/react";
import { renderWithProviders } from "@ui/test-utils/renderWithProviders";
import store from "@store";
import { loadGame, setBaseStats, setStats, readScroll, addScroll } from "@store/gameReducer";
import PlayerBanes from "@entities/UI/PlayerBanes";
import Boons from "@entities/UI/Boons";
import type { StatusEffect } from "@entities/UI/StatusEffects";
import AbilityCard from "./AbilityCard";
import Abilities from "../templates/Abilities";
import ScrollTooltip from "./ScrollTooltip";
import { SPELL_VALUES } from "@/lib/spellValues";

vi.mock("react-tooltip", () => ({
    Tooltip: ({ children }: { children: React.ReactNode }) => <div role="tooltip">{children}</div>,
}));

function makeBanes() {
    const time = { now: 1000, addEvent: () => ({ remove: vi.fn(), getRemaining: () => 0 }) };
    return new PlayerBanes(
        { time } as never,
        {
            stats: {},
            refreshSpeed: vi.fn(),
        } as never
    );
}

afterEach(() => {
    makeBanes().cleanup();
});
const current = () => screen.getByRole("list", { name: "Current effect values" });
const next = () => screen.getByText(/^Next:/);

describe("live ability previews", () => {
    it("updates open details for gear, boons and overridden banes, then reverts on expiry", () => {
        store.dispatch(
            loadGame({
                character: "Mage",
                stats: { magic_power: 100 },
                base_stats: { magic_power: 100 },
            })
        );
        renderWithProviders(<AbilityCard spell="Fireball" level={1} resourceType="mana" />, {
            store,
        });
        const banes = makeBanes();
        expect(current()).toHaveTextContent("Damage: 100 per hit");
        expect(next()).toHaveTextContent("Damage: 135 per hit");
        act(() => {
            store.dispatch(setBaseStats({ magic_power: 200 }));
            store.dispatch(setStats({ magic_power: 200 }));
        });
        expect(current()).toHaveTextContent("Damage: 155 per hit");
        const time = { now: 1000, addEvent: () => ({ remove: vi.fn(), getRemaining: () => 0 }) };
        const boons = new Boons({ time } as never, {} as never);
        const boon = {
            name: "powerinfusion",
            duration: 10,
            value: SPELL_VALUES.PowerInfusion.modifiers,
        } as unknown as StatusEffect;
        act(() => boons.addEffect(boon));
        expect(current()).toHaveTextContent("Damage: 177 per hit");
        act(() => banes.apply({ kind: "weaken", stats: { magic_power: (power) => -power * 0.5 } }));
        expect(current()).toHaveTextContent("Damage: 111 per hit");
        expect(next()).toHaveTextContent("Damage: 149.85 per hit");
        // Re-resolve against new gear while the overridden bane is active.
        act(() => store.dispatch(setStats({ magic_power: 300 })));
        expect(current()).toHaveTextContent("Damage: 127.5 per hit");
        expect(banes.modify(store.getState().game.stats).magic_power).toBe(150);
        act(() => banes.expire("weaken"));
        expect(current()).toHaveTextContent("Damage: 210 per hit");
        act(() => boons.removeEffect(boon));
        expect(current()).toHaveTextContent("Damage: 155 per hit");
        boons.cleanup();
    });
    it("refreshes custom stat functions, floors at zero, and clears on cleanup", () => {
        store.dispatch(loadGame({ character: "Mage", stats: { magic_power: 100 } }));
        renderWithProviders(<AbilityCard spell="Fireball" level={1} resourceType="mana" />, {
            store,
        });
        const banes = makeBanes();
        act(() => banes.apply({ kind: "weaken" }));
        expect(current()).toHaveTextContent("Damage: 86.25 per hit");
        act(() =>
            banes.apply({ kind: "weaken", stats: { magic_power: (power) => -power * power } })
        );
        expect(current()).toHaveTextContent("Damage: 45 per hit");
        // Runtime modifier functions never enter saved Redux state.
        expect(JSON.stringify(store.getState())).not.toContain("modifiers");
        act(() => banes.cleanup());
        expect(current()).toHaveTextContent("Damage: 100 per hit");
    });
    it("updates learned level without reopening and hides Next at L3", () => {
        store.dispatch(
            loadGame({
                level: { currentLevel: 50, xpRemaining: 0, toNextLevel: 0 }, // all passive slots open
                character: "Mage",
                currentArea: "town",
                learnedSpells: { Fireball: 1 },
                abilityLoadout: ["Fireball", null, null, null, null],
                stats: { magic_power: 100, resource_type: "mana" },
            })
        );
        renderWithProviders(<Abilities />, { store });
        act(() => {
            store.dispatch(addScroll("Fireball", 3));
            store.dispatch(readScroll("Fireball", 3));
        });
        expect(current()).toHaveTextContent("Damage: 180 per hit");
        expect(screen.queryByText(/^Next:/)).toBeNull();
    });
    it("agrees with scroll details at the scroll level using live stats", () => {
        store.dispatch(loadGame({ character: "Cleric", stats: { magic_power: 100 } }));
        renderWithProviders(
            <>
                <AbilityCard spell="Smite" level={2} resourceType="mana" />
                <ScrollTooltip
                    id="scroll"
                    spell="Smite"
                    level={2}
                    status={{ state: "learn", readable: true, hint: "Read" }}
                />
            </>,
            { store }
        );
        const cardValues = within(screen.getByTestId("ability-card")).getByRole("list").textContent;
        expect(within(screen.getByRole("tooltip")).getByRole("list").textContent).toBe(cardValues);
        expect(cardValues).toContain("Damage: 94.5 per hit");
        expect(cardValues).toContain("Healing: 54 HP");
        expect(within(screen.getByRole("tooltip")).queryByText(/^Next:/)).toBeNull();
    });
    it("uses base stats for buff bonuses while details stay open", () => {
        store.dispatch(
            loadGame({
                character: "Warrior",
                stats: { attack_power: 500 },
                base_stats: { attack_power: 100 },
            })
        );
        renderWithProviders(<AbilityCard spell="Enrage" level={1} resourceType="rage" />, {
            store,
        });
        expect(current()).toHaveTextContent("Attack power: +20");
        act(() => store.dispatch(setBaseStats({ attack_power: 200 })));
        expect(current()).toHaveTextContent("Attack power: +40");
    });
});
